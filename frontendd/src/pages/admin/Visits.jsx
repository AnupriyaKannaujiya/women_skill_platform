import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import api from "../../lib/api";
import { Empty, Loading } from "../../components/ui";
import TrailMap from "../../components/TrailMap";
import { usePageTitle } from "../../lib/usePageTitle";
import { formatDate, getError, phoneHref } from "../../lib/format";
import { mapsLink } from "../../lib/geo";

const REFRESH_MS = 30 * 1000;
const RED = "#c62828";
const AMBER = "#b7791f";

const tone = (visit) => (visit.sos ? RED : visit.overdue || visit.stale ? AMBER : "#2d6a4f");

// Everyone who is on a home visit right now, on one map.
function AdminVisits() {
  usePageTitle("Live visits");
  const [visits, setVisits] = useState(null);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState("");
  const [trail, setTrail] = useState(null);

  useEffect(() => {
    let cancelled = false;
    const load = () =>
      api
        .get("/admin/live-visits")
        .then((response) => {
          if (cancelled) return;
          setVisits(response.data.visits || []);
          setError("");
        })
        .catch((err) => {
          if (!cancelled) setError(getError(err, "Could not load live visits."));
        });
    load();
    const timer = setInterval(load, REFRESH_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, []);

  // The chosen visit's full trail, refreshed with the list.
  useEffect(() => {
    if (!selected) return undefined;
    let cancelled = false;
    const load = () =>
      api
        .get(`/bookings/${selected}/trail`)
        .then((response) => {
          if (!cancelled) setTrail({ id: selected, points: response.data.points || [] });
        })
        .catch(() => {});
    load();
    const timer = setInterval(load, REFRESH_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [selected]);

  const select = useCallback((id) => setSelected((current) => (current === id ? "" : id)), []);

  const markers = useMemo(
    () =>
      (visits || [])
        .filter((visit) => visit.lastLocation?.lat)
        .map((visit) => ({
          id: visit._id,
          lat: visit.lastLocation.lat,
          lng: visit.lastLocation.lng,
          accuracy: selected === visit._id ? visit.lastLocation.accuracy : undefined,
          color: tone(visit),
          label: `${visit.provider?.name || "Provider"} · ${visit.service}`,
          permanent: selected === visit._id,
        })),
    [visits, selected],
  );

  const points = trail && trail.id === selected ? trail.points : [];

  if (!visits && !error) return <Loading label="Loading live visits" />;

  return (
    <div>
      <p className="eyebrow">Admin</p>
      <h1 className="section-title" style={{ margin: "8px 0 8px" }}>Live visits</h1>
      <p className="muted" style={{ marginBottom: 14 }}>
        Providers who tapped “I've arrived” and have not checked out yet. Their phone sends a location every minute. Red =
        SOS, amber = overdue or no signal for 15+ minutes. Refreshes every 30 seconds. Active SOS alerts are on the{" "}
        <Link to="/admin/sos">SOS page</Link>.
      </p>
      {error ? <div className="note note-error">{error}</div> : null}

      {visits?.length ? (
        <>
          <TrailMap
            points={points}
            markers={markers}
            fitKey={`${selected}|${markers.length}`}
            onSelect={select}
            height={380}
            label="Map of providers on visits"
          />
          <div style={{ marginTop: 14 }}>
            {visits.map((visit) => (
              <article
                className={selected === visit._id ? "booking visit-row selected" : "booking visit-row"}
                key={visit._id}
              >
                <div className="booking-head">
                  <div>
                    <h3>
                      {visit.provider?.name || "Provider"}{" "}
                      {visit.provider?.phone ? (
                        <a className="help" href={phoneHref(visit.provider.phone)}>{visit.provider.phone}</a>
                      ) : null}
                    </h3>
                    <p className="muted">
                      {visit.service} with {visit.customer?.name || "customer"}
                      {visit.customer?.phone ? (
                        <> · <a href={phoneHref(visit.customer.phone)}>{visit.customer.phone}</a></>
                      ) : null}
                    </p>
                  </div>
                  <span className="cluster">
                    {visit.sos ? <span className="badge badge-sos">🚨 SOS</span> : null}
                    {visit.overdue ? <span className="badge badge-overdue">Overdue</span> : null}
                    {visit.stale ? <span className="badge badge-overdue">No signal</span> : null}
                    {!visit.sos && !visit.overdue && !visit.stale ? <span className="badge badge-accepted">On visit</span> : null}
                  </span>
                </div>
                <dl className="meta-grid">
                  <div><dt>Where</dt><dd>{visit.serviceMode === "at_provider" ? "At her place" : visit.address}</dd></div>
                  <div><dt>Arrived</dt><dd>{formatDate(visit.checkInAt)} · planned end {visit.endDate ? formatDate(visit.endDate) : "—"}</dd></div>
                  <div>
                    <dt>Last location</dt>
                    <dd>
                      {visit.lastLocation?.at ? (
                        <>
                          {formatDate(visit.lastLocation.at)}
                          {visit.lastLocation.accuracy ? ` (±${visit.lastLocation.accuracy} m)` : ""} ·{" "}
                          <a href={mapsLink(visit.lastLocation)} target="_blank" rel="noreferrer">Google Maps</a>
                        </>
                      ) : (
                        "None received"
                      )}
                    </dd>
                  </div>
                </dl>
                <button className="btn btn-line btn-sm" type="button" onClick={() => select(visit._id)} disabled={!visit.lastLocation?.at}>
                  {selected === visit._id ? "Hide trail" : "Show trail on map"}
                </button>
              </article>
            ))}
          </div>
        </>
      ) : (
        <Empty title="Nobody is on a visit right now" text="Providers appear here when they tap “I've arrived” on a home visit." />
      )}
    </div>
  );
}

export default AdminVisits;
