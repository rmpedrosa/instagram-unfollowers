import React, { useState } from "react";
import { Typename, UserNode } from "../model/user";
import { clearWhitelist } from "../utils/whitelist-manager";
import { Language, t } from "../utils/i18n";

interface WhitelistManagerProps {
  whitelistedUsers: readonly UserNode[];
  onWhitelistUpdate: (users: readonly UserNode[]) => void;
  lang: Language;
}

export const WhitelistManager = ({ whitelistedUsers, onWhitelistUpdate, lang }: WhitelistManagerProps) => {
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [showPasteArea, setShowPasteArea] = useState(false);
  const [pasteText, setPasteText] = useState("");

  const handleClear = () => {
    if (!confirm(t(lang, "clearWhitelistConfirm"))) {
      return;
    }
    clearWhitelist();
    onWhitelistUpdate([]);
    setMessage({ type: "success", text: t(lang, "whitelistCleared") });
    setTimeout(() => setMessage(null), 3000);
  };

  const handlePasteSubmit = () => {
    const rawTokens = pasteText
      .split(/[\s,;\n\r\t]+/)
      .map(s => s.replace(/^@+/, '').trim().toLowerCase())
      .filter(s => s.length > 0 && /^[a-zA-Z0-9._]+$/.test(s));

    if (rawTokens.length === 0) {
      setMessage({ type: "error", text: t(lang, "noValidUsernamesFound") });
      setTimeout(() => setMessage(null), 4000);
      return;
    }

    const uniqueUsernames = Array.from(new Set(rawTokens));
    const existingUsernames = new Set(whitelistedUsers.map(u => u.username.toLowerCase()));
    const toAdd = uniqueUsernames.filter(u => !existingUsernames.has(u));

    if (toAdd.length === 0) {
      setMessage({ type: "success", text: t(lang, "pastedUsersAlreadyExist") });
      setTimeout(() => setMessage(null), 4000);
      return;
    }

    const newNodes: UserNode[] = toAdd.map(username => ({
      id: `pasted_${username}_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      username,
      full_name: username,
      profile_pic_url: `https://api.dicebear.com/9.x/initials/svg?seed=${encodeURIComponent(username)}&backgroundColor=0f172a,1f2937,312e81&fontFamily=Verdana`,
      is_private: false,
      is_verified: false,
      followed_by_viewer: true,
      follows_viewer: false,
      requested_by_viewer: false,
      reel: {
        id: `pasted_${username}_${Date.now()}`,
        expiring_at: 0,
        has_pride_media: false,
        latest_reel_media: 0,
        seen: null,
        owner: {
          __typename: Typename.GraphUser,
          id: `pasted_${username}_${Date.now()}`,
          profile_pic_url: `https://api.dicebear.com/9.x/initials/svg?seed=${encodeURIComponent(username)}`,
          username,
        },
      },
    }));

    const updated = [...whitelistedUsers, ...newNodes];
    onWhitelistUpdate(updated);
    setPasteText("");
    setShowPasteArea(false);
    setMessage({
      type: "success",
      text: newNodes.length === 1 ? t(lang, "pastedUserAddedOne") : t(lang, "pastedUsersAdded", newNodes.length),
    });
    setTimeout(() => setMessage(null), 5000);
  };

  // Every button sets type="button": this sits inside the settings form, where a plain
  // <button> would submit it and close the sheet.
  return (
    <div className="wl">
      <div className="wl-head">
        <h3>{t(lang, "whitelistTitle")}</h3>
        <span className="wl-count">{t(lang, "whitelistCountLabel", whitelistedUsers.length)}</span>
      </div>
      <p className="sheet-hint">{t(lang, "whitelistTip")}</p>

      {message && (
        <p className={message.type === "error" ? "inline-msg is-error" : "inline-msg"} role="status">
          {message.text}
        </p>
      )}

      <div className="wl-actions">
        <button type="button" className="ws-btn" aria-expanded={showPasteArea} onClick={() => setShowPasteArea(!showPasteArea)}>
          {t(lang, "pasteWhitelist")}
        </button>
        <span className="spacer" />
        <button type="button" className="ws-btn ws-btn-ghost is-danger" onClick={handleClear} disabled={whitelistedUsers.length === 0}>
          {t(lang, "clearWhitelist")}
        </button>
      </div>

      {showPasteArea && (
        <div className="paste-box">
          <textarea
            className="ws-input paste-textarea"
            aria-label={t(lang, "pasteWhitelist")}
            placeholder={t(lang, "pasteWhitelistPlaceholder")}
            value={pasteText}
            onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setPasteText(e.currentTarget.value)}
            rows={3}
          />
          <button type="button" className="ws-btn ws-btn-primary" onClick={handlePasteSubmit}>
            {t(lang, "addPastedToWhitelist")}
          </button>
        </div>
      )}
    </div>
  );
};
