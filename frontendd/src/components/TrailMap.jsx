import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

const CLAY = "#9c4224";

// OpenStreetMap with an optional trail (line) and round markers.
// The view is re-fitted only when `fitKey` changes, so auto-refresh does not undo the viewer's zoom.
function TrailMap({ points = [], markers = [], fitKey = "", height = 340, onSelect, label = "Map" }) {
  const box = useRef(null);
  const map = useRef(null);
  const layer = useRef(null);
  const fitted = useRef(null);

  useEffect(() => {
    const instance = L.map(box.current, { scrollWheelZoom: false }).setView([26.85, 80.95], 12);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(instance);
    layer.current = L.layerGroup().addTo(instance);
    map.current = instance;
    return () => {
      instance.remove();
      map.current = null;
      layer.current = null;
      fitted.current = null;
    };
  }, []);

  useEffect(() => {
    const group = layer.current;
    if (!group || !map.current) return;
    group.clearLayers();
    const bounds = [];

    if (points.length > 1) {
      L.polyline(points.map((point) => [point.lat, point.lng]), { color: CLAY, weight: 4, opacity: 0.75 }).addTo(group);
    }
    points.forEach((point, index) => {
      bounds.push([point.lat, point.lng]);
      if (index === 0 && points.length > 1) {
        L.circleMarker([point.lat, point.lng], { radius: 5, color: "#fff", weight: 2, fillColor: "#74685f", fillOpacity: 1 })
          .bindTooltip("Check-in")
          .addTo(group);
      }
    });

    markers.forEach((marker) => {
      const color = marker.color || CLAY;
      if (marker.accuracy && marker.accuracy < 3000) {
        L.circle([marker.lat, marker.lng], { radius: marker.accuracy, color, weight: 1, fillOpacity: 0.08 }).addTo(group);
      }
      const dot = L.circleMarker([marker.lat, marker.lng], {
        radius: 9,
        color: "#fff",
        weight: 3,
        fillColor: color,
        fillOpacity: 1,
      }).addTo(group);
      if (marker.label) dot.bindTooltip(marker.label, { direction: "top", permanent: Boolean(marker.permanent) });
      if (onSelect && marker.id) dot.on("click", () => onSelect(marker.id));
      bounds.push([marker.lat, marker.lng]);
    });

    if (fitted.current !== fitKey && bounds.length) {
      fitted.current = fitKey;
      if (bounds.length === 1) map.current.setView(bounds[0], 16);
      else map.current.fitBounds(bounds, { padding: [36, 36], maxZoom: 17 });
    }
  }, [points, markers, fitKey, onSelect]);

  return <div ref={box} className="trail-map" style={{ height }} role="img" aria-label={label} />;
}

export default TrailMap;
