// The place on a map, with a pin he can drag.
//
// A geocoder is never exact in a small town: it names the nearest thing it knows,
// which can be the next street's shop. So the point is shown on the map and the
// pin can be moved by hand; wherever the pin lands is the address that gets read
// back and kept.
import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

export function SpotMap({
  lat,
  lng,
  zoom = 17,
  onMove,
}: {
  lat: number;
  lng: number;
  zoom?: number;
  onMove: (lat: number, lng: number) => void;
}) {
  const box = useRef<HTMLDivElement | null>(null);
  const map = useRef<L.Map | null>(null);
  const pin = useRef<L.Marker | null>(null);
  const moved = useRef(onMove);
  moved.current = onMove;

  useEffect(() => {
    if (!box.current || map.current) return;
    const m = L.map(box.current, {
      center: [lat, lng],
      zoom,
      zoomControl: true,
      attributionControl: true,
    });
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: "© OpenStreetMap",
    }).addTo(m);
    const icon = L.divIcon({
      className: "spotpin",
      html: '<div class="spotpin-dot"></div>',
      iconSize: [22, 22],
      iconAnchor: [11, 11],
    });
    const marker = L.marker([lat, lng], { icon, draggable: true }).addTo(m);
    marker.on("dragend", () => {
      const p = marker.getLatLng();
      moved.current(p.lat, p.lng);
    });
    m.on("click", (e: L.LeafletMouseEvent) => {
      marker.setLatLng(e.latlng);
      moved.current(e.latlng.lat, e.latlng.lng);
    });
    map.current = m;
    pin.current = marker;
    // The sheet is laid out after it opens; without this the tiles are half drawn.
    setTimeout(() => m.invalidateSize(), 120);
    return () => {
      m.remove();
      map.current = null;
      pin.current = null;
    };
    // The map is made once for the sheet that is open; later points move the pin.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!map.current || !pin.current) return;
    pin.current.setLatLng([lat, lng]);
    map.current.setView([lat, lng], map.current.getZoom(), { animate: true });
  }, [lat, lng]);

  return <div className="spotmap" ref={box} />;
}
