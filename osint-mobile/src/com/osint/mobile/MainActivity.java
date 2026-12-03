package com.osint.mobile;

import android.app.Activity;
import android.content.SharedPreferences;
import android.content.res.ColorStateList;
import android.graphics.Color;
import android.graphics.Typeface;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.text.InputType;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * OSINT 聚合工具 · Android 手机版。
 * 架构：原生界面 + HttpURLConnection 对接 osint-desktop 的 Express 后端。
 * 后端地址在设置里填写（默认 http://127.0.0.1:3999），本机回环仅用于模拟器/同机场景；
 * 真机访问局域网后端时，需把后端绑定到网卡并放开对应 Origin 白名单。
 */
public class MainActivity extends Activity {

    private static final String PREFS = "osint";
    private static final String KEY_BASE = "baseUrl";
    private static final String DEFAULT_BASE = "http://127.0.0.1:3999";

    private static final int BG = Color.parseColor("#0F1115");
    private static final int PANEL = Color.parseColor("#1A1D24");
    private static final int BORDER = Color.parseColor("#2A2F3A");
    private static final int FG = Color.parseColor("#E6E9EF");
    private static final int MUTED = Color.parseColor("#8B93A7");
    private static final int ACC = Color.parseColor("#4F8CFF");
    private static final int OK = Color.parseColor("#36D399");
    private static final int WARN = Color.parseColor("#FBBD23");

    private final ExecutorService pool = Executors.newSingleThreadExecutor();
    private final Handler ui = new Handler(Looper.getMainLooper());

    private SharedPreferences prefs;
    private Api api;

    private EditText urlInput;
    private EditText queryInput;
    private EditText batchInput;
    private TextView badge;

    private LinearLayout resultBox;
    private LinearLayout batchBox;
    private LinearLayout historyBox;
    private LinearLayout targetBox;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        prefs = getSharedPreferences(PREFS, MODE_PRIVATE);
        String saved = prefs.getString(KEY_BASE, DEFAULT_BASE);
        api = new Api(saved);
        buildUi(saved);
        refreshHealth();
    }

    @Override
    protected void onDestroy() {
        super.onDestroy();
        pool.shutdownNow();
    }

    // ------------------------------------------------------------- 基础控件

    private int dp(float v) {
        return (int) TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v,
                getResources().getDisplayMetrics());
    }

    private TextView text(String s, float size, int color, boolean bold) {
        TextView t = new TextView(this);
        t.setText(s);
        t.setTextSize(size);
        t.setTextColor(color);
        if (bold) t.setTypeface(Typeface.DEFAULT_BOLD);
        return t;
    }

    private LinearLayout.LayoutParams lp(int topMarginDp) {
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        p.topMargin = dp(topMarginDp);
        return p;
    }

    private LinearLayout card() {
        LinearLayout c = new LinearLayout(this);
        c.setOrientation(LinearLayout.VERTICAL);
        c.setBackgroundColor(PANEL);
        c.setPadding(dp(14), dp(12), dp(14), dp(12));
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        p.topMargin = dp(14);
        c.setLayoutParams(p);
        return c;
    }

    private Button button(String label, boolean ghost) {
        Button b = new Button(this);
        b.setText(label);
        b.setAllCaps(false);
        b.setTextSize(14f);
        b.setTextColor(Color.WHITE);
        b.setBackgroundTintList(ColorStateList.valueOf(ghost ? Color.parseColor("#222732") : ACC));
        b.setPadding(dp(12), dp(9), dp(12), dp(9));
        return b;
    }

    private EditText input(String hint, int minLines, int inputType) {
        EditText e = new EditText(this);
        e.setHint(hint);
        e.setHintTextColor(MUTED);
        e.setTextColor(FG);
        e.setTextSize(14f);
        e.setBackgroundColor(Color.parseColor("#2D3340"));
        e.setPadding(dp(12), dp(10), dp(12), dp(10));
        e.setMinLines(minLines);
        e.setInputType(inputType);
        return e;
    }

    private void clear(LinearLayout c) {
        c.removeAllViews();
    }

    private void note(LinearLayout c, String msg, int color) {
        c.addView(text(msg, 13f, color, false));
    }

    // ------------------------------------------------------------- 界面搭建

    private void buildUi(String savedBase) {
        ScrollView scroll = new ScrollView(this);
        scroll.setBackgroundColor(BG);

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(BG);
        root.setPadding(dp(16), dp(18), dp(16), dp(28));
        scroll.addView(root, new ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        // 标题 + 状态
        LinearLayout head = new LinearLayout(this);
        head.setOrientation(LinearLayout.HORIZONTAL);
        head.setGravity(Gravity.CENTER_VERTICAL);
        head.addView(text("个人信息聚合工具", 20f, FG, true));
        badge = text("  连接中…", 12f, MUTED, false);
        head.addView(badge);
        root.addView(head);

        // ① 后端设置
        LinearLayout setCard = card();
        setCard.addView(text("后端地址", 14f, ACC, true));
        urlInput = input("http://192.168.x.x:3999", 1,
                InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        urlInput.setText(savedBase);
        setCard.addView(urlInput, lp(8));
        LinearLayout setRow = new LinearLayout(this);
        setRow.setOrientation(LinearLayout.HORIZONTAL);
        Button save = button("保存并检测", false);
        Button reset = button("恢复默认", true);
        save.setOnClickListener(v -> saveBase());
        reset.setOnClickListener(v -> {
            urlInput.setText(DEFAULT_BASE);
            saveBase();
        });
        setRow.addView(save);
        setRow.addView(reset);
        setCard.addView(setRow, lp(8));
        root.addView(setCard);

        // ② 单条聚合查询
        LinearLayout qCard = card();
        qCard.addView(text("聚合查询", 14f, ACC, true));
        queryInput = input("输入 手机号 / 身份证号", 1, InputType.TYPE_CLASS_TEXT);
        qCard.addView(queryInput, lp(8));
        Button run = button("开始聚合", false);
        run.setOnClickListener(v -> runScan());
        qCard.addView(run, lp(8));
        resultBox = new LinearLayout(this);
        resultBox.setOrientation(LinearLayout.VERTICAL);
        qCard.addView(resultBox, lp(10));
        root.addView(qCard);

        // ③ 批量解析
        LinearLayout bCard = card();
        bCard.addView(text("批量解析", 14f, ACC, true));
        batchInput = input("每行一条：手机号 或 身份证号", 4,
                InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_MULTI_LINE);
        bCard.addView(batchInput, lp(8));
        Button batch = button("批量解析与抓取", false);
        batch.setOnClickListener(v -> runBatch());
        bCard.addView(batch, lp(8));
        batchBox = new LinearLayout(this);
        batchBox.setOrientation(LinearLayout.VERTICAL);
        bCard.addView(batchBox, lp(10));
        root.addView(bCard);

        // ④ 历史记录
        LinearLayout hCard = card();
        hCard.addView(text("历史记录", 14f, ACC, true));
        Button hist = button("刷新历史", true);
        hist.setOnClickListener(v -> loadHistory());
        hCard.addView(hist, lp(8));
        historyBox = new LinearLayout(this);
        historyBox.setOrientation(LinearLayout.VERTICAL);
        hCard.addView(historyBox, lp(10));
        root.addView(hCard);

        // ⑤ 已接入数据源
        LinearLayout tCard = card();
        tCard.addView(text("已接入数据源", 14f, ACC, true));
        Button tgt = button("刷新数据源", true);
        tgt.setOnClickListener(v -> loadTargets());
        tCard.addView(tgt, lp(8));
        targetBox = new LinearLayout(this);
        targetBox.setOrientation(LinearLayout.VERTICAL);
        tCard.addView(targetBox, lp(10));
        root.addView(tCard);

        setContentView(scroll);
    }

    // ------------------------------------------------------------- 工具方法

    private void saveBase() {
        String base = Api.normalize(urlInput.getText().toString());
        urlInput.setText(base);
        prefs.edit().putString(KEY_BASE, base).apply();
        api = new Api(base);
        refreshHealth();
    }

    private void runBackground(Runnable r) {
        pool.execute(r);
    }

    private void postUi(Runnable r) {
        ui.post(r);
    }

    private static List<String> splitLines(String raw) {
        List<String> out = new ArrayList<>();
        if (raw == null) return out;
        for (String line : raw.split("\\r?\\n")) {
            String s = line.trim();
            if (s.contains(",")) s = s.split(",")[0].trim();
            if (!s.isEmpty()) out.add(s);
        }
        return out;
    }

    private static String opt(JSONObject o, String k) {
        if (o == null) return "";
        String v = o.optString(k, "");
        return v == null ? "" : v;
    }

    // ------------------------------------------------------------- 健康检查

    private void refreshHealth() {
        badge.setText("  连接中…");
        badge.setTextColor(MUTED);
        runBackground(() -> {
            try {
                JSONObject j = api.get("/api/health");
                JSONArray sc = j.optJSONArray("scanners");
                final String names = sc == null ? "" : sc.join(", ").replace("\"", "");
                postUi(() -> {
                    badge.setText("  已加载数据源: " + (names.isEmpty() ? "无" : names));
                    badge.setTextColor(OK);
                });
            } catch (Exception e) {
                final String msg = e.getMessage();
                postUi(() -> {
                    badge.setText("  后端未连接");
                    badge.setTextColor(WARN);
                });
            }
        });
    }

    // ------------------------------------------------------------- 单条查询

    private void runScan() {
        final String q = queryInput.getText().toString().trim();
        if (q.isEmpty()) {
            Toast.makeText(this, "请先输入手机号或身份证号", Toast.LENGTH_SHORT).show();
            return;
        }
        clear(resultBox);
        note(resultBox, "聚合中…", MUTED);
        runBackground(() -> {
            try {
                JSONObject body = new JSONObject();
                body.put("input", q);
                final JSONObject j = api.post("/api/scan", body);
                postUi(() -> renderScan(j));
            } catch (Exception e) {
                final String msg = e.getMessage();
                postUi(() -> {
                    clear(resultBox);
                    note(resultBox, "请求失败：" + msg, WARN);
                });
            }
        });
    }

    private void renderScan(JSONObject j) {
        clear(resultBox);
        JSONObject std = j.optJSONObject("standard");

        LinearLayout profile = card();
        profile.addView(text("个人档案", 13f, ACC, true));
        String[][] rows = {
                {"姓名", opt(std, "name")},
                {"户籍 / 住址", opt(std, "address")},
                {"电话号", opt(std, "phone")},
                {"身份证号", opt(std, "idcard")},
        };
        for (String[] r : rows) {
            String v = r[1].isEmpty() ? "未获取到（需配置非公开数据源）" : r[1];
            int color = r[1].isEmpty() ? MUTED : FG;
            LinearLayout kv = new LinearLayout(this);
            kv.setOrientation(LinearLayout.HORIZONTAL);
            kv.addView(text(r[0], 13f, MUTED, false));
            TextView val = text("  " + v, 13f, color, false);
            kv.addView(val);
            profile.addView(kv, lp(4));
        }
        resultBox.addView(profile);

        JSONArray results = j.optJSONArray("results");
        if (results == null || results.length() == 0) {
            note(resultBox, "未匹配到任何本地数据源；联网后将检索公开足迹。", MUTED);
            return;
        }
        for (int i = 0; i < results.length(); i++) {
            JSONObject item = results.optJSONObject(i);
            if (item == null) continue;
            String source = item.optString("source", "未知源");
            LinearLayout c = card();
            String valid = "";
            if (item.optBoolean("valid", false)) valid = " 校验通过";
            else if (item.has("valid")) valid = " 校验失败";
            c.addView(text(source + valid, 13f, ACC, true));

            String err = item.optString("error", "");
            if (!err.isEmpty()) {
                note(c, "错误：" + err, WARN);
            } else {
                JSONObject data = item.optJSONObject("data");
                if (data != null) appendObject(c, data, "");
            }
            resultBox.addView(c);
        }
    }

    private void appendObject(LinearLayout c, JSONObject obj, String prefix) {
        JSONArray keys = obj.names();
        if (keys == null) return;
        for (int i = 0; i < keys.length(); i++) {
            String k = keys.optString(i);
            Object v = obj.opt(k);
            String label = prefix.isEmpty() ? k : prefix + "." + k;
            if (v instanceof JSONObject) {
                appendObject(c, (JSONObject) v, label);
            } else if (v instanceof JSONArray) {
                JSONArray arr = (JSONArray) v;
                StringBuilder sb = new StringBuilder();
                for (int a = 0; a < arr.length(); a++) {
                    Object av = arr.opt(a);
                    sb.append(av == null ? "" : String.valueOf(av));
                    if (a < arr.length() - 1) sb.append(", ");
                }
                c.addView(text(label + "：" + sb, 13f, FG, false), lp(3));
            } else {
                String s = v == null ? "" : String.valueOf(v);
                if (!s.isEmpty()) c.addView(text(label + "：" + s, 13f, FG, false), lp(3));
            }
        }
    }

    // ------------------------------------------------------------- 批量

    private void runBatch() {
        final List<String> items = splitLines(batchInput.getText().toString());
        if (items.isEmpty()) {
            Toast.makeText(this, "请先填写要解析的条目", Toast.LENGTH_SHORT).show();
            return;
        }
        clear(batchBox);
        note(batchBox, "处理中…（" + items.size() + " 条）", MUTED);
        runBackground(() -> {
            try {
                JSONObject body = new JSONObject();
                body.put("items", new JSONArray(items));
                final JSONObject j = api.post("/api/batch", body);
                postUi(() -> renderBatch(j));
            } catch (Exception e) {
                final String msg = e.getMessage();
                postUi(() -> {
                    clear(batchBox);
                    note(batchBox, "失败：" + msg, WARN);
                });
            }
        });
    }

    private void renderBatch(JSONObject j) {
        clear(batchBox);
        JSONArray results = j.optJSONArray("results");
        if (results == null || results.length() == 0) {
            note(batchBox, "没有返回结果", MUTED);
            return;
        }
        for (int i = 0; i < results.length(); i++) {
            JSONObject r = results.optJSONObject(i);
            if (r == null) continue;
            JSONObject std = r.optJSONObject("standard");
            JSONObject prof = r.optJSONObject("profile");
            LinearLayout c = card();
            c.addView(text(r.optString("input", ""), 13f, ACC, true));
            String[][] rows = {
                    {"姓名", opt(std, "name")},
                    {"住址", opt(std, "address")},
                    {"省", opt(prof, "province")},
                    {"市", opt(prof, "city")},
                    {"运营商", opt(prof, "operator")},
                    {"出生", opt(prof, "birth")},
                    {"性别", opt(prof, "gender")},
            };
            for (String[] row : rows) {
                if (!row[1].isEmpty()) {
                    c.addView(text(row[0] + "：" + row[1], 13f, FG, false), lp(3));
                }
            }
            batchBox.addView(c);
        }
    }

    // ------------------------------------------------------------- 历史

    private void loadHistory() {
        clear(historyBox);
        note(historyBox, "加载中…", MUTED);
        runBackground(() -> {
            try {
                JSONObject j = api.get("/api/history");
                final JSONArray items = j.optJSONArray("items");
                postUi(() -> {
                    clear(historyBox);
                    if (items == null || items.length() == 0) {
                        note(historyBox, "暂无历史记录", MUTED);
                        return;
                    }
                    for (int i = 0; i < items.length(); i++) {
                        JSONObject t = items.optJSONObject(i);
                        if (t == null) continue;
                        JSONObject std = t.optJSONObject("standard");
                        LinearLayout c = card();
                        String title = "#" + t.optString("id", "") + "  " + t.optString("input", "");
                        c.addView(text(title, 13f, ACC, true));
                        c.addView(text(t.optString("created_at", ""), 11f, MUTED, false), lp(3));
                        String name = opt(std, "name");
                        String addr = opt(std, "address");
                        if (!name.isEmpty()) c.addView(text("姓名：" + name, 13f, FG, false), lp(3));
                        if (!addr.isEmpty()) c.addView(text("住址：" + addr, 13f, FG, false), lp(3));
                        historyBox.addView(c);
                    }
                });
            } catch (Exception e) {
                final String msg = e.getMessage();
                postUi(() -> {
                    clear(historyBox);
                    note(historyBox, "加载失败：" + msg, WARN);
                });
            }
        });
    }

    // ------------------------------------------------------------- 数据源

    private void loadTargets() {
        clear(targetBox);
        note(targetBox, "加载中…", MUTED);
        runBackground(() -> {
            try {
                JSONObject j = api.get("/api/quick/targets");
                final JSONArray list = j.optJSONArray("targets");
                postUi(() -> {
                    clear(targetBox);
                    if (list == null || list.length() == 0) {
                        note(targetBox, "还没有接入任何数据源", MUTED);
                        return;
                    }
                    for (int i = 0; i < list.length(); i++) {
                        JSONObject t = list.optJSONObject(i);
                        if (t == null) continue;
                        LinearLayout c = card();
                        String pill = t.optBoolean("enabled", false) ? "启用" : "停用";
                        c.addView(text(pill + "  " + t.optString("name", "(未命名)"), 13f,
                                t.optBoolean("enabled", false) ? OK : MUTED, true));
                        c.addView(text(t.optString("url", ""), 12f, MUTED, false), lp(3));
                        c.addView(text("类型：" + t.optString("type", "") + "  方法："
                                + t.optString("method", ""), 12f, MUTED, false), lp(3));
                        targetBox.addView(c);
                    }
                });
            } catch (Exception e) {
                final String msg = e.getMessage();
                postUi(() -> {
                    clear(targetBox);
                    note(targetBox, "加载失败：" + msg, WARN);
                });
            }
        });
    }
}
