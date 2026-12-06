import { useEffect, useMemo, useState } from "react";
import { useParams } from "react-router-dom";
import api from "../lib/api";
import { formatDate, getError } from "../lib/format";
import { mapsLink } from "../lib/geo";
import { usePageTitle } from "../lib/usePageTitle";
import { Loading } from "../components/ui";
import TrailMap from "../components/TrailMap";

const REFRESH_MS = 30 * 1000;

// Public page behind the link a provider sends to family during a home visit.
function Trip() {
  usePageTitle("Live trip");
  const { token } = useParams();
  const [trip, setTrip] = useState(null);
  const [error, setError] = useState("");
  const [loadedAt, setLoadedAt] = useState(null);

  useEffect(() => {
    let cancelled = false;
    const load = () =>
      api
        .get(`/trip/${token}`)
        .then((response) => {
          if (cancelled) return;
          setTrip(response.data.trip);
          setError("");
          setLoadedAt(new Date());
        })
        .catch((err) => {
          if (!cancelled) setError(getError(err, "Could not load this trip."));
        });
    load();
    const timer = setInterval(load, REFRESH_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [token]);

  const last = trip?.lastLocation;
  const markers = useMemo(
    () => (last ? [{ lat: last.lat, lng: last.lng, accuracy: last.accuracy, label: "Now", permanent: true }] : []),
    [last],
  );

  if (!trip && !error) return <Loading label="Loading trip" />;

  if (!trip) {
    return (
      <section className="container section" style={{ maxWidth: 720 }}>
        <h1 className="section-title">Trip link</h1>
        <p className="note note-error" style={{ marginTop: 14 }}>{error}</p>
        <p className="muted" style={{ marginTop: 10 }}>
          Trip links stop working a few hours after the visit. If you are worried about her, call her, and call 112 in an
          emergency.
        </p>
      </section>
    );
  }

  const name = trip.providerName || "She";
  const status = trip.cancelled
    ? ["Cancelled", "badge-cancelled"]
    : trip.state === "live"
      ? ["On the visit now", "badge-accepted"]
      : trip.state === "ended"
        ? ["Left safely", "badge-completed"]
        : ["Not started yet", "badge-pending"];

  return (
    <section className="container section" style={{ maxWidth: 860 }}>
      <p className="eyebrow">Live trip · Women Skill</p>
      <div className="cluster" style={{ justifyContent: "space-between", margin: "8px 0 14px" }}>
        <h1 className="section-title" style={{ margin: 0 }}>{name}&apos;s visit</h1>
        <span className={`badge ${status[1]}`}>{status[0]}</span>
      </div>

      {trip.sos ? (
        <div className="note note-error" role="alert" style={{ marginBottom: 12 }}>
          🚨 <strong>{name} pressed SOS at {formatDate(trip.sos.at)}.</strong> The Women Skill team has been alerted. Call her
          now. If you cannot reach her, call <a href="tel:112">112</a>.
          {trip.sos.location?.lat ? (
            <> · <a href={mapsLink(trip.sos.location)} target="_blank" rel="noreferrer">SOS location</a></>
          ) : null}
        </div>
      ) : null}
      {trip.overdue ? (
        <div className="note note-warn" role="alert" style={{ marginBottom: 12 }}>
          ⏰ She planned to finish by {formatDate(trip.endDate)} and has not checked out yet. Please call her.
        </div>
      ) : null}
      {trip.stale ? (
        <div className="note note-warn" style={{ marginBottom: 12 }}>
          📵 No location update for over 15 minutes. Her phone may be off, out of network or locked. The last known place
          is shown.
        </div>
      ) : null}
      {trip.state === "ended" ? (
        <div className="note" style={{ marginBottom: 12 }}>
          ✅ {name} checked out at {formatDate(trip.checkOutAt)}. Location sharing has stopped.
        </div>
      ) : null}
      {trip.state === "upcoming" && !trip.cancelled ? (
        <div className="note" style={{ marginBottom: 12 }}>
          Her live location will appear here when she taps “I've arrived” (booked for {formatDate(trip.bookingDate)}).
        </div>
      ) : null}

      {trip.state === "live" ? (
        <TrailMap points={trip.points} markers={markers} fitKey={token} height={380} label={`${name}'s live location`} />
      ) : null}

      <dl className="meta-grid" style={{ marginTop: 14 }}>
        <div><dt>Service</dt><dd>{trip.service}</dd></div>
        <div><dt>Where</dt><dd>{trip.place || "—"}</dd></div>
        <div><dt>Booked</dt><dd>{formatDate(trip.bookingDate)}{trip.endDate ? ` – ${formatDate(trip.endDate)}` : ""}</dd></div>
        <div><dt>Arrived</dt><dd>{trip.checkInAt ? formatDate(trip.checkInAt) : "Not yet"}</dd></div>
        {last ? (
          <div>
            <dt>Last update</dt>
            <dd>
              {formatDate(last.at)}{last.accuracy ? ` (±${last.accuracy} m)` : ""} ·{" "}
              <a href={mapsLink(last)} target="_blank" rel="noreferrer">Open in Google Maps</a>
            </dd>
          </div>
        ) : null}
      </dl>

      <p className="help" style={{ marginTop: 14 }}>
        This page refreshes every 30 seconds{loadedAt ? ` (last checked ${formatDate(loadedAt)})` : ""}. Only people with
        the link can see it, and it stops working a few hours after the visit.
        {error ? <span className="error-text"> {error}</span> : null}
      </p>
    </section>
  );
}

export default Trip;
