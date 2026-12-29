// Mapa da "Minha rota de hoje" (Leaflet + desenho do Mapbox: sem custo do Google).
// As coordenadas das paradas vêm do "Ordenar". Carregado só quando aparece na tela.
import React, { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

export interface MapStop {
  id: string;
  lat: number;
  lng: number;
  position: number; // número da parada na rota
  status: 'pending' | 'delivered' | 'failed';
  retry?: boolean; // "ninguém em casa", vai tentar de novo
}

interface Props {
  stops: MapStop[];
  selectedId?: string;
  onSelect?: (id: string) => void;
  className?: string;
  interactive?: boolean;
}

// Chave pública do Mapbox, configurada na Vercel (VITE_MAPBOX_TOKEN).
// Sem chave, volta para o OpenStreetMap, que serve só para teste.
const MAPBOX_TOKEN: string = (import.meta as any).env?.VITE_MAPBOX_TOKEN || '';

const baseLayer = () => MAPBOX_TOKEN
  ? L.tileLayer(`https://api.mapbox.com/styles/v1/mapbox/streets-v12/tiles/512/{z}/{x}/{y}@2x?access_token=${MAPBOX_TOKEN}`, {
      tileSize: 512,
      zoomOffset: -1,
      maxZoom: 20,
      attribution: '© <a href="https://www.mapbox.com/about/maps/" target="_blank">Mapbox</a> © <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a>',
    })
  : L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' });

const pinHtml = (s: MapStop, selected: boolean) => {
  const base = 'display:flex;align-items:center;justify-content:center;border-radius:9999px;font:800 11px Inter,system-ui,sans-serif;box-shadow:0 1px 4px rgba(0,0,0,.35);';
  if (s.status === 'delivered') return `<div style="${base}width:22px;height:22px;background:#16a34a;color:#fff;border:2px solid #fff">✓</div>`;
  if (s.status === 'failed') return `<div style="${base}width:22px;height:22px;background:#f59e0b;color:#fff;border:2px solid #fff">!</div>`;
  if (selected) return `<div style="${base}width:32px;height:32px;background:#2563eb;color:#fff;border:3px solid #fff;font-size:13px;box-shadow:0 0 0 6px rgba(37,99,235,.25)">${s.position}</div>`;
  return `<div style="${base}width:24px;height:24px;background:#fff;color:#0f172a;border:2px solid ${s.retry ? '#f59e0b' : '#0f172a'}">${s.position}</div>`;
};

const RouteMap: React.FC<Props> = ({ stops, selectedId, onSelect, className, interactive = true }) => {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const layer = useRef<L.LayerGroup | null>(null);
  const fitted = useRef(false);
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;

  useEffect(() => {
    if (!el.current || map.current) return;
    const m = L.map(el.current, {
      zoomControl: interactive,
      attributionControl: true,
      dragging: interactive,
      scrollWheelZoom: interactive,
      touchZoom: interactive,
      doubleClickZoom: interactive,
      boxZoom: false,
      keyboard: false,
    });
    baseLayer().addTo(m);
    layer.current = L.layerGroup().addTo(m);
    map.current = m;
    // O tamanho do mapa pode mudar depois de montar (abas, animação)
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => m.invalidateSize()) : null;
    ro?.observe(el.current);
    return () => { ro?.disconnect(); m.remove(); map.current = null; layer.current = null; fitted.current = false; };
  }, [interactive]);

  useEffect(() => {
    const m = map.current;
    const g = layer.current;
    if (!m || !g) return;
    g.clearLayers();
    if (stops.length === 0) { m.setView([-15.8, -47.9], 4); return; }
    const done = stops.filter(s => s.status !== 'pending');
    const pending = stops.filter(s => s.status === 'pending');
    const lastDone = done[done.length - 1];
    if (done.length > 1) L.polyline(done.map(s => [s.lat, s.lng] as [number, number]), { color: '#94a3b8', weight: 4, dashArray: '2 8', lineCap: 'round' }).addTo(g);
    const ahead = [...(lastDone ? [lastDone] : []), ...pending];
    if (ahead.length > 1) L.polyline(ahead.map(s => [s.lat, s.lng] as [number, number]), { color: '#2563eb', weight: 5, opacity: 0.9, lineJoin: 'round' }).addTo(g);
    // Pendentes por cima das resolvidas; a selecionada por cima de todas
    [...done, ...pending].forEach(s => {
      const sel = s.id === selectedId;
      const size = sel ? 32 : s.status === 'pending' ? 24 : 22;
      const mk = L.marker([s.lat, s.lng], {
        icon: L.divIcon({ html: pinHtml(s, sel), className: '', iconSize: [size, size], iconAnchor: [size / 2, size / 2] }),
        zIndexOffset: sel ? 1000 : s.status === 'pending' ? 500 - s.position : 0,
        keyboard: false,
      });
      if (onSelectRef.current) mk.on('click', () => onSelectRef.current?.(s.id));
      mk.addTo(g);
    });
    if (!fitted.current) {
      const bounds = L.latLngBounds(stops.map(s => [s.lat, s.lng] as [number, number]));
      m.fitBounds(bounds, { padding: [28, 28], maxZoom: 16 });
      fitted.current = true;
    }
  }, [stops, selectedId]);

  // Centraliza na parada escolhida
  useEffect(() => {
    const m = map.current;
    const s = stops.find(x => x.id === selectedId);
    if (m && s && interactive) m.panTo([s.lat, s.lng], { animate: true });
  }, [selectedId]); // eslint-disable-line react-hooks/exhaustive-deps

  return <div ref={el} className={`isolate z-0 ${className || ''}`} data-testid="mapa-rota" />;
};

export default RouteMap;
