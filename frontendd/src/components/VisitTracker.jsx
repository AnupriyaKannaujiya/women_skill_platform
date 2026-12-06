import { useEffect, useState } from "react";
import api from "../lib/api";
import { getError } from "../lib/format";
import { getLocation } from "../lib/geo";
import { useToast } from "../context/ToastContext";
import { Modal } from "./ui";

// How often her phone sends a point while she is on a visit.
const SEND_EVERY_MS = 60 * 1000;

const ago = (time, now) => {
  if (!time) return "not yet";
  const minutes = Math.floor((now - new Date(time).getTime()) / 60000);
  if (minutes < 1) return "just now";
  return `${minutes} min ago`;
};

// Shown to providers on every page while they are checked in to a home visit.
// Sends her location every minute until she checks out, and lets her share a
// read-only trip link with family.
function VisitTracker() {
  const toast = useToast();
  const [visit, setVisit] = useState(null);
  const [version, setVersion] = useState(0);
  const [sentAt, setSentAt] = useState(null);
  const [locationError, setLocationError] = useState("");
  const [now, setNow] = useState(() => Date.now());
  const [sharing, setSharing] = useState(false);
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState(false);

  // Which visit is live (re-checked after check-in/out and every few minutes).
  useEffect(() => {
    let cancelled = false;
    api
      .get("/bookings/provider/active-visit")
      .then((response) => {
        if (cancelled) return;
        const next = response.data.visit;
        setVisit(next);
        if (next?.lastLocation?.at) setSentAt(next.lastLocation.at);
        if (next?.tripUrl) setLink(next.tripUrl);
      })
      .catch(() => {});
    const bump = () => setVersion((value) => value + 1);
    window.addEventListener("visit-changed", bump);
    const timer = setInterval(bump, 5 * 60 * 1000);
    return () => {
      cancelled = true;
      window.removeEventListener("visit-changed", bump);
      clearInterval(timer);
    };
  }, [version]);

  const visitId = visit?._id;

  // Send a point now and then every minute while the visit is live.
  useEffect(() => {
    if (!visitId) return undefined;
    let stopped = false;
    const send = async () => {
      try {
        const point = await getLocation({ timeout: 15000 });
        if (stopped) return;
        await api.post(`/bookings/${visitId}/location`, point);
        if (stopped) return;
        setSentAt(new Date().toISOString());
        setLocationError("");
      } catch (err) {
        if (stopped) return;
        if (err?.response?.status === 400 || err?.response?.status === 404) {
          // She checked out (maybe on another device).
          setVersion((value) => value + 1);
          return;
        }
        setLocationError(err?.response ? getError(err) : err.message);
      }
    };
    send();
    const timer = setInterval(send, SEND_EVERY_MS);
    const clock = setInterval(() => setNow(Date.now()), 20 * 1000);
    return () => {
      stopped = true;
      clearInterval(timer);
      clearInterval(clock);
    };
  }, [visitId]);

  if (!visit) return null;

  const openShare = async () => {
    setSharing(true);
    if (link) return;
    try {
      const response = await api.post(`/bookings/${visit._id}/share-trip`, {});
      setLink(response.data.url);
    } catch (err) {
      toast(getError(err), "error");
    }
  };

  const emailContacts = async () => {
    setBusy(true);
    try {
      const response = await api.post(`/bookings/${visit._id}/share-trip`, { emailContacts: true });
      setLink(response.data.url);
      toast(response.data.emailed ? response.data.message : "No emergency contact has an email. Add one on the Safety page.", response.data.emailed ? "ok" : "error");
    } catch (err) {
      toast(getError(err), "error");
    } finally {
      setBusy(false);
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      toast("Link copied.", "ok");
    } catch {
      toast("Could not copy. Select the link and copy it.", "error");
    }
  };

  const shareText = `I'm at a Women Skill booking (${visit.service}). Follow my live location until I check out: ${link}`;

  return (
    <>
      <div className={locationError ? "visit-pill visit-pill-error" : "visit-pill"} role="status">
        <span className="visit-dot" aria-hidden="true" />
        <span className="visit-pill-text">
          {locationError ? (
            <>
              <strong>Location not sent.</strong> {locationError}
            </>
          ) : (
            <>
              <strong>Live location on</strong> · {visit.service}
              {visit.customerName ? ` with ${visit.customerName}` : ""} · sent {ago(sentAt, now)}
            </>
          )}
        </span>
        <button className="btn btn-line btn-sm" type="button" onClick={openShare}>
          Share trip
        </button>
      </div>

      {sharing ? (
        <Modal title="Share your trip" onClose={() => setSharing(false)}>
          <p className="muted" style={{ marginBottom: 10 }}>
            Anyone with this link can see where you are until you tap “I've left safely” (and a short while after). The
            Women Skill team can always see it.
          </p>
          <label className="field">
            <span>Trip link</span>
            <input readOnly value={link || "Creating link…"} onFocus={(e) => e.target.select()} />
          </label>
          <div className="cluster">
            <button className="btn btn-line btn-sm" type="button" disabled={!link} onClick={copy}>
              Copy link
            </button>
            <a
              className={link ? "btn btn-sage btn-sm" : "btn btn-sage btn-sm disabled"}
              href={link ? `https://wa.me/?text=${encodeURIComponent(shareText)}` : undefined}
              target="_blank"
              rel="noreferrer"
            >
              Send on WhatsApp
            </a>
            <a className={link ? "btn btn-line btn-sm" : "btn btn-line btn-sm disabled"} href={link ? `sms:?&body=${encodeURIComponent(shareText)}` : undefined}>
              SMS
            </a>
            <button className="btn btn-primary btn-sm" type="button" disabled={busy} onClick={emailContacts}>
              {busy ? "Sending…" : "Email my emergency contacts"}
            </button>
          </div>
        </Modal>
      ) : null}
    </>
  );
}

export default VisitTracker;
