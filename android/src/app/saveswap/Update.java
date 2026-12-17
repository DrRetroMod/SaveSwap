// Updates. The whole app is the bundled page, so a new version is a new page: it is downloaded from GitHub, checked,
// kept in the app's private storage and shown at once. Nothing is installed, so Android has nothing to ask.
package app.saveswap;

import android.app.Activity;
import android.content.Context;
import android.content.SharedPreferences;
import android.util.Base64;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.zip.GZIPInputStream;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

class Update {
    static final String API = "https://api.github.com/repos/DrRetroMod/SaveSwap/releases/latest";
    static final String FILES = "https://github.com/DrRetroMod/SaveSwap/releases/download/";
    static final int MAX = 50 << 20;
    static final int SHELL = 1; // raise it when a page needs something new from Main.java or bridge.js

    static class Problem extends Exception { Problem(String text) { super(text); } }
    final Activity app; final SharedPreferences prefs; final File folder; final String own; String running, version, url, sha256;
    Update(Activity app) {
        this.app = app; prefs = app.getSharedPreferences("update", Context.MODE_PRIVATE); folder = new File(app.getFilesDir(), "pages"); String v = "0.0.0";
        try { v = app.getPackageManager().getPackageInfo(app.getPackageName(), 0).versionName; } catch (Exception e) { /* always there */ }
        own = running = v;
    }

    /** The page to show: the newest stored one, or the one in the APK. A stored page that did not start last time is removed. */
    synchronized byte[] page() throws IOException {
        String trying = prefs.getString("trying", ""); if (!trying.isEmpty()) { new File(folder, trying).delete(); prefs.edit().remove("trying").putString("failed", trying).commit(); }
        running = own; String[] list = folder.list();
        if (list != null) for (String v : list) { if (v.matches(NUMBER) && compare(v, running) > 0) running = v; }
        if (list != null) for (String v : list) if (!v.equals(running)) new File(folder, v).delete();
        boolean stored = !running.equals(own); if (stored) prefs.edit().putString("trying", running).commit();
        String html = new String(all(stored ? new FileInputStream(new File(folder, running)) : app.getAssets().open("index.html"), MAX), "UTF-8"), bridge = new String(all(app.getAssets().open("bridge.js"), MAX), "UTF-8");
        int at = html.indexOf("</head>"); return (html.substring(0, at) + "<script>" + bridge + "</script>" + html.substring(at)).getBytes("UTF-8");
    }
    /** The page reports whether it started. False means: load again, to get the one before it. */
    synchronized boolean shown(boolean works) { if (works) prefs.edit().remove("trying").apply(); return works || running.equals(own); }

    /** Answers one command of the page with JSON. Runs away from the screen's thread. */
    synchronized String run(String name) {
        try {
            switch (name) {
                case "state": return new JSONObject().put("check", prefs.getBoolean("check", true)).put("auto", prefs.getBoolean("auto", true)).toString();
                case "check:on": case "check:off": prefs.edit().putBoolean("check", name.endsWith("on")).apply(); break;
                case "auto:on": case "auto:off": prefs.edit().putBoolean("auto", name.endsWith("on")).apply(); break;
                case "launch": if (prefs.getBoolean("check", true) && Math.abs(System.currentTimeMillis() - prefs.getLong("last", 0)) > 86400000L) return check(); break;
                case "check": return check();
                case "install": install(); return "{\"done\":\"Restarting…\"}";
                default:
            }
            return "{}";
        } catch (Exception e) {
            String text = e instanceof Problem ? e.getMessage() : e instanceof IOException ? "GitHub could not be reached. Check your internet connection." : "The update did not work.";
            return "{\"error\":" + JSONObject.quote(text) + "}";
        }
    }
    static final String NUMBER = "\\d{1,4}\\.\\d{1,4}\\.\\d{1,4}";
    static byte[] all(InputStream from, int max) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream(); byte[] part = new byte[65536];
        try (InputStream in = from) { for (int n; (n = in.read(part)) > 0; ) { if (out.size() + n > max) throw new IOException("Too large"); out.write(part, 0, n); } }
        return out.toByteArray();
    }
    static byte[] get(String from) throws IOException, Problem {
        HttpURLConnection c = (HttpURLConnection) new URL(from).openConnection();
        try {
            c.setConnectTimeout(20000); c.setReadTimeout(60000); c.setRequestProperty("User-Agent", "SaveSwap");
            if (c.getResponseCode() != 200) throw new Problem("GitHub answered with error " + c.getResponseCode() + ". Try again later.");
            ByteArrayOutputStream out = new ByteArrayOutputStream(); byte[] part = new byte[65536];
            try (InputStream in = c.getInputStream()) { for (int n; (n = in.read(part)) > 0; ) { if (out.size() + n > MAX) throw new Problem("The download is larger than expected."); out.write(part, 0, n); } }
            return out.toByteArray();
        } finally { c.disconnect(); }
    }
    static int compare(String a, String b) {
        String[] x = a.split("\\."), y = b.split("\\.");
        for (int i = 0; i < 3; i++) { int d = Integer.compare(Integer.parseInt(x[i]), Integer.parseInt(y[i])); if (d != 0) return d; }
        return 0;
    }
    String check() throws Exception {
        JSONObject d; String v;
        try { d = new JSONObject(new String(get(API), "UTF-8")); v = d.getString("tag_name").replaceFirst("^v", ""); } catch (JSONException e) { throw new Problem("The answer from GitHub could not be read."); }
        if (!v.matches(NUMBER)) throw new Problem("The newest release has no usable version number.");
        prefs.edit().putLong("last", System.currentTimeMillis()).apply(); version = v; url = null; int size = 0; JSONArray list = d.getJSONArray("assets");
        for (int i = 0; i < list.length(); i++) {
            JSONObject a = list.getJSONObject(i); String link = a.getString("browser_download_url"), hash = a.optString("digest");
            if (a.getString("name").equals("SaveSwap-" + v + "-update.json.gz") && link.startsWith(FILES) && hash.matches("sha256:[0-9a-f]{64}")) { url = link; sha256 = hash.substring(7); size = a.getInt("size"); }
        }
        return new JSONObject().put("version", v).put("newer", compare(v, running) > 0).put("size", size).put("failed", v.equals(prefs.getString("failed", ""))).toString();
    }
    void install() throws Exception {
        if (version == null || compare(version, running) <= 0) throw new Problem("You have the newest version.");
        if (url == null) throw new Problem("This release has no update for Android yet. Try again later.");
        byte[] file = get(url); StringBuilder hex = new StringBuilder(); for (byte b : MessageDigest.getInstance("SHA-256").digest(file)) hex.append(String.format("%02x", b));
        if (!hex.toString().equals(sha256)) throw new Problem("The download is damaged, so nothing was changed. Try again.");
        byte[] html; int needs;
        try {
            JSONObject d = new JSONObject(new String(all(new GZIPInputStream(new ByteArrayInputStream(file)), MAX), "UTF-8")); needs = d.getInt("android");
            html = Base64.decode(d.getJSONObject("files").getString("index.html"), Base64.DEFAULT); if (!d.getString("version").equals(version) || !new String(html, "UTF-8").contains("</head>")) throw new JSONException("");
        } catch (JSONException | IOException e) { throw new Problem("The update does not hold what it should, so nothing was changed."); }
        if (needs > SHELL) throw new Problem("This update does not fit this version of the app, so nothing was changed.");
        folder.mkdirs(); File tmp = new File(folder, "new"); try (OutputStream out = new FileOutputStream(tmp)) { out.write(html); }
        if (!tmp.renameTo(new File(folder, version))) throw new Problem("The update could not be stored.");
        app.runOnUiThread(() -> ((Main) app).restart());
    }
}
