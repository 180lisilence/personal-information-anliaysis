package com.osint.mobile;

import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;

/**
 * 后端 HTTP 客户端：对接 osint-desktop 的 Express 接口。
 * 仅使用 java.* 与 android 内置 org.json，无第三方依赖。
 */
public class Api {

    private final String base;

    public Api(String base) {
        this.base = normalize(base);
    }

    public static String normalize(String base) {
        if (base == null) base = "";
        base = base.trim();
        while (base.endsWith("/")) base = base.substring(0, base.length() - 1);
        if (base.isEmpty()) base = "http://127.0.0.1:3999";
        if (!base.startsWith("http://") && !base.startsWith("https://")) {
            base = "http://" + base;
        }
        return base;
    }

    public String base() {
        return base;
    }

    public JSONObject get(String path) throws Exception {
        return request("GET", path, null);
    }

    public JSONObject post(String path, JSONObject body) throws Exception {
        return request("POST", path, body);
    }

    private JSONObject request(String method, String path, JSONObject body) throws Exception {
        String url = base + (path.startsWith("/") ? path : "/" + path);
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setRequestMethod(method);
        c.setConnectTimeout(15000);
        c.setReadTimeout(30000);
        c.setRequestProperty("Content-Type", "application/json; charset=utf-8");
        c.setRequestProperty("Accept", "application/json");

        byte[] payload = null;
        if (body != null) {
            payload = body.toString().getBytes(StandardCharsets.UTF_8);
            c.setDoOutput(true);
        }
        if (payload != null) {
            OutputStream os = c.getOutputStream();
            os.write(payload);
            os.flush();
            os.close();
        }

        int status = c.getResponseCode();
        InputStream in = status >= 200 && status < 300 ? c.getInputStream() : c.getErrorStream();
        String text = readAll(in);
        c.disconnect();

        JSONObject j;
        try {
            j = new JSONObject(text);
        } catch (Exception e) {
            j = new JSONObject();
            j.put("raw", text);
        }
        if (status >= 400) {
            throw new Exception(j.optString("error", "HTTP " + status));
        }
        return j;
    }

    private static String readAll(InputStream in) throws IOException {
        if (in == null) return "";
        BufferedReader r = new BufferedReader(new InputStreamReader(in, StandardCharsets.UTF_8));
        StringBuilder sb = new StringBuilder();
        String line;
        while ((line = r.readLine()) != null) sb.append(line).append('\n');
        r.close();
        return sb.toString().trim();
    }
}
