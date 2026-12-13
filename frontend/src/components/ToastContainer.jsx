import React from "react";
import useStore from "../store/useStore";

const TYPE_STYLES = {
  success: { border: "rgba(34,197,94,0.4)",  icon: "✓" },
  error:   { border: "rgba(239,68,68,0.4)",  icon: "✕" },
  warning: { border: "rgba(245,158,11,0.4)", icon: "!" },
  info:    { border: "rgba(59,142,240,0.4)", icon: "i" },
};

export default function ToastContainer() {
  const { toasts, removeToast } = useStore();

  return (
    <div style={{ position: "fixed", bottom: 18, right: 18, zIndex: 999, display: "flex", flexDirection: "column", gap: 8, maxWidth: 360 }}>
      {toasts.map(t => {
        const s = TYPE_STYLES[t.type] || TYPE_STYLES.info;
        const isUrl = t.message && t.message.startsWith("http");
        return (
          <div
            key={t.id}
            style={{
              background: "var(--card)",
              border: "1px solid " + s.border,
              borderRadius: 9,
              padding: "11px 14px",
              fontSize: 13,
              fontWeight: 500,
              boxShadow: "0 6px 20px rgba(0,0,0,0.35)",
              display: "flex",
              alignItems: "flex-start",
              gap: 10,
              animation: "fadeIn .22s ease",
              cursor: "pointer",
            }}
            onClick={() => removeToast(t.id)}
          >
            <div style={{ fontSize: 12, fontWeight: 700, color: s.border.replace("0.4", "1"), flexShrink: 0, marginTop: 1 }}>{s.icon}</div>
            <div style={{ flex: 1 }}>
              {t.title && <div style={{ fontWeight: 700, marginBottom: 2 }}>{t.title}</div>}
              {isUrl ? (
                <a href={t.message} target="_blank" rel="noreferrer" className="elink" onClick={e => e.stopPropagation()}>
                  {t.message.slice(0, 42)}... ↗
                </a>
              ) : (
                <div style={{ color: "var(--sub)", fontSize: 12 }}>{t.message}</div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
