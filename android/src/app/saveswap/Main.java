// A thin Android window around the bundled page. It adds the open, save and folder pickers,
// files sent from other apps, and a check for unsaved edits. All save logic lives in the page.
package app.saveswap;

import android.app.Activity;
import android.app.ActivityOptions;
import android.app.AlertDialog;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Intent;
import android.database.Cursor;
import android.hardware.display.DisplayManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Message;
import android.provider.DocumentsContract;
import android.provider.DocumentsContract.Document;
import android.provider.OpenableColumns;
import android.util.Base64;
import android.view.Display;
import android.view.View;
import android.view.WindowInsets;
import android.webkit.JavascriptInterface;
import android.webkit.JsResult;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONObject;

public class Main extends Activity {
    static final String PAGE = "https://saveswap.invalid/"; // never leaves the app: the one request is answered by Update.page()
    static final int OPEN = 1, SAVE = 2, FOLDER = 3;
    static final long MAX = 64L << 20;

    WebView web;
    ValueCallback<Uri[]> chooser;
    int saveId; byte[] saveData;
    final List<String> names = new ArrayList<>(); final List<byte[]> datas = new ArrayList<>();
    boolean ready; Intent first; Update update; FrameLayout root; String mode = "system";
    static Main now; Second second; Message window; WebChromeClient chrome; // the second screen, and the page's window on its way there
    final DisplayManager.DisplayListener screens = new DisplayManager.DisplayListener() {
        @Override public void onDisplayAdded(int id) { tell("screensChanged"); }
        @Override public void onDisplayRemoved(int id) { // Android would move the second window over this one
            if (second != null && second.at == id) { closeSecond(); tell("secondLost"); } tell("screensChanged");
        }
        @Override public void onDisplayChanged(int id) { }
    };

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        update = new Update(this); now = this;
        getSystemService(DisplayManager.class).registerDisplayListener(screens, null);
        web = new WebView(this);
        web.setBackgroundColor(getColor(R.color.frame));
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setDomStorageEnabled(true); // the page keeps console keys people add
        web.getSettings().setAllowFileAccess(false);
        web.getSettings().setAllowContentAccess(false);
        web.getSettings().setBlockNetworkLoads(true); // the page itself never uses the internet
        web.getSettings().setSupportMultipleWindows(true); web.getSettings().setJavaScriptCanOpenWindowsAutomatically(true); // only for the second screen
        web.addJavascriptInterface(new Bridge(), "Android");
        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                try {
                    if (r.getUrl().toString().equals(PAGE)) return new WebResourceResponse("text/html", "utf-8", new ByteArrayInputStream(update.page()));
                } catch (IOException e) { /* answered as empty below */ }
                return new WebResourceResponse("text/plain", "utf-8", 404, "Not found", null, new ByteArrayInputStream(new byte[0]));
            }
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { return !r.getUrl().toString().equals(PAGE); }
        });
        chrome = new WebChromeClient() {
            @Override public boolean onCreateWindow(WebView v, boolean dialog, boolean tapped, Message m) { return v == web && openSecond(m); }
            @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> done, FileChooserParams p) {
                if (chooser != null) chooser.onReceiveValue(null);
                chooser = done;
                Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*");
                i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, p.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
                if (!start(i, OPEN)) { chooser = null; return false; }
                return true;
            }
            @Override public boolean onJsConfirm(WebView v, String url, String text, JsResult result) {
                new AlertDialog.Builder(Main.this).setMessage(text).setPositiveButton("Continue", (d, w) -> result.confirm())
                    .setNegativeButton("Cancel", (d, w) -> result.cancel()).setOnCancelListener(d -> result.cancel()).show();
                return true;
            }
        };
        web.setWebChromeClient(chrome);
        root = frame(this, web); setContentView(root);
        if (state == null) first = getIntent();
        web.loadUrl(PAGE);
    }

    /** Puts a page in a frame that keeps clear of the system's bars. */
    @SuppressWarnings("deprecation") static FrameLayout frame(Activity a, WebView web) {
        FrameLayout root = new FrameLayout(a);
        root.setBackgroundColor(a.getColor(R.color.frame));
        root.addView(web);
        root.setOnApplyWindowInsetsListener((v, in) -> {
            if (Build.VERSION.SDK_INT < 30) { v.setPadding(in.getSystemWindowInsetLeft(), in.getSystemWindowInsetTop(), in.getSystemWindowInsetRight(), in.getSystemWindowInsetBottom()); return in.consumeSystemWindowInsets(); }
            android.graphics.Insets i = in.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
            v.setPadding(i.left, i.top, i.right, i.bottom); return WindowInsets.CONSUMED;
        });
        return root;
    }

    boolean start(Intent i, int code) {
        try { startActivityForResult(i, code); return true; } catch (RuntimeException e) { say("This device has no file picker that can do this."); return false; }
    }
    void restart() { ready = false; closeSecond(); web.loadUrl(PAGE); }

    // The second screen
    void tell(String event) { if (ready) web.evaluateJavascript("window." + event + "?.()", null); }
    @SuppressWarnings("deprecation") int screen() { return getWindowManager().getDefaultDisplay().getDisplayId(); }
    /** The screen this app is not on, or null. Screens made for showing apps come first. */
    Display other() {
        DisplayManager m = getSystemService(DisplayManager.class); int own = screen();
        for (Display[] list : new Display[][] { m.getDisplays(DisplayManager.DISPLAY_CATEGORY_PRESENTATION), m.getDisplays() })
            for (Display d : list) if (d.getDisplayId() != own && (d.getFlags() & Display.FLAG_PRIVATE) == 0) return d;
        return null;
    }
    boolean openSecond(Message m) {
        Display d = other(); if (d == null || second != null) return false; window = m;
        try {
            startActivity(new Intent(this, Second.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_MULTIPLE_TASK), ActivityOptions.makeBasic().setLaunchDisplayId(d.getDisplayId()).toBundle()); return true;
        } catch (RuntimeException e) { window = null; say("This device does not let apps use its second screen."); return false; }
    }
    void closeSecond() { Second s = second; second = null; window = null; if (s != null) s.finish(); }

    void say(String text) { new AlertDialog.Builder(this).setMessage(text).setPositiveButton("OK", null).show(); }

    /** What the page can call. These run on a background thread. */
    class Bridge {
        @JavascriptInterface public void save(int id, String name, String data) {
            byte[] bytes = Base64.decode(data, Base64.DEFAULT);
            runOnUiThread(() -> {
                saveId = id; saveData = bytes;
                Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("application/octet-stream").putExtra(Intent.EXTRA_TITLE, name);
                if (!start(i, SAVE)) saved(false);
            });
        }
        @JavascriptInterface public void copy(String text) {
            runOnUiThread(() -> getSystemService(ClipboardManager.class).setPrimaryClip(ClipData.newPlainText("SaveSwap", text)));
        }
        @JavascriptInterface public void theme(String to) { runOnUiThread(() -> { mode = to; paint(Main.this, root, web, to); if (second != null) paint(second, second.root, second.web, to); }); }
        @JavascriptInterface public boolean hasSecond() { return other() != null; }
        @JavascriptInterface public void closeSecond() { runOnUiThread(Main.this::closeSecond); }
        @JavascriptInterface public void update(int id, String name) {
            new Thread(() -> { String answer = JSONObject.quote(update.run(name)); runOnUiThread(() -> web.evaluateJavascript("androidAnswer(" + id + "," + answer + ")", null)); }).start();
        }
        @JavascriptInterface public void pickFolder() { runOnUiThread(() -> start(new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE), FOLDER)); }
        @JavascriptInterface public String names() { synchronized (names) { return new JSONArray(names).toString(); } }
        @JavascriptInterface public String data(int i) { synchronized (names) { return Base64.encodeToString(datas.get(i), Base64.NO_WRAP); } }
        @JavascriptInterface public void clear() { synchronized (names) { names.clear(); datas.clear(); } }
        @JavascriptInterface public void ready(boolean works) { runOnUiThread(() -> { if (!update.shown(works)) { web.loadUrl(PAGE); return; } ready = true; if (first != null) { receive(first); first = null; } }); }
    }
    /** Colors the strips around the page to match the theme chosen in it. */
    @SuppressWarnings("deprecation") static void paint(Activity a, FrameLayout root, WebView web, String mode) {
        boolean night = (a.getResources().getConfiguration().uiMode & android.content.res.Configuration.UI_MODE_NIGHT_MASK) == android.content.res.Configuration.UI_MODE_NIGHT_YES;
        boolean dark = "dark".equals(mode) || (night && !"light".equals(mode)); int c = dark ? 0xFF26252B : 0xFFF4F3F0;
        root.setBackgroundColor(c); web.setBackgroundColor(c); a.getWindow().setStatusBarColor(c); a.getWindow().setNavigationBarColor(dark ? c : 0xFF000000);
        View v = a.getWindow().getDecorView(); int on = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR; v.setSystemUiVisibility(dark ? v.getSystemUiVisibility() & ~on : v.getSystemUiVisibility() | on);
    }
    void saved(boolean ok) { saveData = null; web.evaluateJavascript("androidSaved(" + saveId + "," + ok + ")", null); }

    @Override protected void onActivityResult(int code, int answer, Intent i) {
        Uri uri = answer == RESULT_OK && i != null ? i.getData() : null;
        if (code == OPEN && chooser != null) {
            Uri[] list = uri == null ? null : new Uri[] { uri };
            if (answer == RESULT_OK && i != null && i.getClipData() != null) { list = new Uri[i.getClipData().getItemCount()]; for (int n = 0; n < list.length; n++) list[n] = i.getClipData().getItemAt(n).getUri(); }
            chooser.onReceiveValue(list); chooser = null;
        } else if (code == SAVE) {
            if (uri == null || saveData == null) { saved(false); return; }
            final byte[] bytes = saveData;
            new Thread(() -> {
                String error = null;
                try (OutputStream out = getContentResolver().openOutputStream(uri, "wt")) { out.write(bytes); } catch (Exception e) { error = "The file could not be saved. " + e.getMessage(); }
                final String why = error; runOnUiThread(() -> { if (why != null) say(why); saved(why == null); });
            }).start();
        } else if (code == FOLDER && uri != null) load(() -> {
            String id = DocumentsContract.getTreeDocumentId(uri); String name = label(DocumentsContract.buildDocumentUriUsingTree(uri, id));
            walk(uri, id, name + "/", new long[1]); return name;
        });
    }

    @Override protected void onNewIntent(Intent i) { super.onNewIntent(i); if (ready) receive(i); else first = i; }
    @SuppressWarnings("deprecation") void receive(Intent i) {
        Uri uri = Intent.ACTION_SEND.equals(i.getAction()) ? (Uri) i.getParcelableExtra(Intent.EXTRA_STREAM) : Intent.ACTION_VIEW.equals(i.getAction()) ? i.getData() : null;
        if (uri == null || !"content".equals(uri.getScheme())) return; // only files another app shares, never a path
        load(() -> { add(label(uri), uri, new long[1]); return null; });
    }

    interface Work { String run() throws Exception; }
    /** Reads files away from the screen's thread, then tells the page to collect them. */
    void load(Work work) {
        new Thread(() -> {
            synchronized (names) { names.clear(); datas.clear(); }
            try {
                String folder = work.run(); String arg = folder == null ? "''" : JSONObject.quote(folder);
                runOnUiThread(() -> web.evaluateJavascript("androidOpened(" + arg + ")", null));
            } catch (Exception | OutOfMemoryError e) { synchronized (names) { names.clear(); datas.clear(); } runOnUiThread(() -> say(e instanceof IOException ? e.getMessage() : "This could not be opened.")); }
        }).start();
    }
    void add(String name, Uri uri, long[] total) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream(); byte[] part = new byte[65536];
        try (InputStream in = getContentResolver().openInputStream(uri)) {
            if (in == null) throw new IOException("This file could not be opened.");
            for (int n; (n = in.read(part)) > 0; ) { total[0] += n; if (total[0] > MAX) throw new IOException("This is more than 64 MB, which is too much to open this way. Open just one game’s save."); out.write(part, 0, n); }
        }
        synchronized (names) { names.add(name); datas.add(out.toByteArray()); }
    }
    void walk(Uri tree, String id, String path, long[] total) throws IOException {
        String[] want = { Document.COLUMN_DOCUMENT_ID, Document.COLUMN_DISPLAY_NAME, Document.COLUMN_MIME_TYPE };
        try (Cursor c = getContentResolver().query(DocumentsContract.buildChildDocumentsUriUsingTree(tree, id), want, null, null, null)) {
            while (c != null && c.moveToNext()) {
                if (Document.MIME_TYPE_DIR.equals(c.getString(2))) walk(tree, c.getString(0), path + c.getString(1) + "/", total);
                else add(path + c.getString(1), DocumentsContract.buildDocumentUriUsingTree(tree, c.getString(0)), total);
            }
        }
    }
    String label(Uri uri) {
        try (Cursor c = getContentResolver().query(uri, new String[] { OpenableColumns.DISPLAY_NAME }, null, null, null)) {
            if (c != null && c.moveToFirst() && c.getString(0) != null) return c.getString(0);
        } catch (RuntimeException e) { /* the sender gives no name */ }
        return "save";
    }

    @Override public void onBackPressed() {
        web.evaluateJavascript("hasUnsavedEdits()", dirty -> {
            if (!"true".equals(dirty)) { finish(); return; }
            new AlertDialog.Builder(this).setMessage("You have edits that are not saved. Close anyway?").setPositiveButton("Close", (d, w) -> finish()).setNegativeButton("Cancel", null).show();
        });
    }
    @Override protected void onDestroy() { getSystemService(DisplayManager.class).unregisterDisplayListener(screens); closeSecond(); if (now == this) now = null; web.destroy(); super.onDestroy(); }
}
