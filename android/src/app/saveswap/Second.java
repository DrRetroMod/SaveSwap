// The other screen of a device with two. It shows a window that the page in Main opened, so both screens share one page and one save.
package app.saveswap;

import android.app.Activity;
import android.os.Bundle;
import android.os.Message;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

public class Second extends Activity {
    WebView web; FrameLayout root; int at;

    @SuppressWarnings("deprecation") @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        Main main = Main.now; Message window = main == null ? null : main.window;
        if (window == null) { finish(); return; } // Android brought back only this screen
        main.window = null; main.second = this;
        at = getWindowManager().getDefaultDisplay().getDisplayId();
        if (at == main.screen()) { finish(); main.say("This device does not let apps use its second screen."); return; }
        web = new WebView(this);
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setAllowFileAccess(false);
        web.getSettings().setAllowContentAccess(false);
        web.getSettings().setBlockNetworkLoads(true);
        web.setWebViewClient(new WebViewClient() { @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { return true; } });
        web.setWebChromeClient(main.chrome);
        root = Main.frame(this, web); setContentView(root); Main.paint(this, root, web, main.mode);
        ((WebView.WebViewTransport) window.obj).setWebView(web); window.sendToTarget();
    }
    @Override protected void onDestroy() {
        Main main = Main.now; if (main != null && main.second == this) { main.second = null; main.tell("secondClosed"); }
        if (web != null) web.destroy(); super.onDestroy();
    }
}
