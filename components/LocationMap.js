'use client';
import { useEffect, useRef } from 'react';
import 'leaflet/dist/leaflet.css';

// Free satellite imagery (Esri World Imagery) with place-name labels on top, for a hybrid view.
const SATELLITE = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
const LABELS = 'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}';

export default function LocationMap({ points }) {
  const el = useRef(null);
  const mapRef = useRef(null);
  const layerRef = useRef(null);
  const LRef = useRef(null);
  const pointsRef = useRef(points);
  const fitted = useRef(false);

  function draw() {
    const L = LRef.current;
    const map = mapRef.current;
    const layer = layerRef.current;
    if (!L || !map || !layer) return;
    layer.clearLayers();
    const bounds = [];
    for (const p of pointsRef.current) {
      const latlng = [Number(p.Lat), Number(p.Lng)];
      if (!Number.isFinite(latlng[0]) || !Number.isFinite(latlng[1])) continue;
      L.circleMarker(latlng, { radius: 9, color: '#fff', weight: 2, fillColor: '#2e90fa', fillOpacity: 1 })
        .bindTooltip(p.Username, { permanent: true, direction: 'top', offset: [0, -8] })
        .addTo(layer);
      bounds.push(latlng);
    }
    if (!fitted.current && bounds.length) {
      map.fitBounds(bounds, { padding: [40, 40], maxZoom: 15 });
      fitted.current = true;
    }
  }

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const L = (await import('leaflet')).default;
      if (cancelled || !el.current) return;
      LRef.current = L;
      const map = L.map(el.current).setView([30.38, 69.35], 5);
      L.tileLayer(SATELLITE, {
        maxZoom: 19,
        attribution: 'Tiles © Esri — Esri, Maxar, Earthstar Geographics',
      }).addTo(map);
      L.tileLayer(LABELS, { maxZoom: 19 }).addTo(map);
      layerRef.current = L.layerGroup().addTo(map);
      mapRef.current = map;
      draw();
    })();
    return () => {
      cancelled = true;
      mapRef.current?.remove();
      mapRef.current = null;
      layerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    pointsRef.current = points;
    draw();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [points]);

  return <div ref={el} style={{ height: 380, borderRadius: 10, overflow: 'hidden' }} />;
}
