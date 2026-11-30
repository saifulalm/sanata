"use client";

/**
 * ProjectLocationMap
 *
 * Interactive OpenStreetMap using react-leaflet + Leaflet.
 * Uses Nominatim geocoding (no API key required) to convert address → coordinates.
 * Falls back gracefully to a static map image if JS is disabled or geocoding fails.
 */
import { useEffect, useRef, useState } from "react";
import type { Map as LeafletMap, Marker } from "leaflet";
import { MapPin, Navigation, AlertCircle } from "lucide-react";

interface ProjectLocationMapProps {
  location: string | null | undefined;
  projectTitle?: string;
}

interface GeoResult {
  lat: string;
  lon: string;
  display_name: string;
}

async function geocodeNominatim(address: string): Promise<GeoResult | null> {
  try {
    const q = encodeURIComponent(address);
    const res = await fetch(
      `https://nominatim.openstreetmap.org/search?q=${q}&format=json&limit=1&addressdetails=0`,
      {
        headers: {
          "Accept-Language": "id,en",
          "User-Agent": "SanataClientPortal/1.0",
        },
      }
    );
    if (!res.ok) return null;
    const data: GeoResult[] = await res.json();
    return data[0] ?? null;
  } catch {
    return null;
  }
}

export default function ProjectLocationMap({ location, projectTitle }: ProjectLocationMapProps) {
  const mapRef = useRef<HTMLDivElement>(null);
  // Instance peta Leaflet disimpan di ref karena objeknya bukan data yang
  // perlu memicu render ulang React.
  const leafletMap = useRef<LeafletMap | null>(null);
  const markerRef = useRef<Marker | null>(null);
  const [coords, setCoords] = useState<{ lat: number; lon: number } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mapLoaded, setMapLoaded] = useState(false);

  // Geocode when location changes
  useEffect(() => {
    if (!location) {
      // Reset state dilakukan lewat microtask supaya tidak terjadi
      // cascading render di body effect.
      queueMicrotask(() => {
        setCoords(null);
        setError("Lokasi tidak tersedia");
      });
      return;
    }

    let cancelled = false;

    queueMicrotask(() => {
      setLoading(true);
      setError(null);
      setCoords(null);
    });

    geocodeNominatim(location).then((result) => {
      if (cancelled) return;
      setLoading(false);
      if (result) {
        setCoords({ lat: parseFloat(result.lat), lon: parseFloat(result.lon) });
      } else {
        setError("Tidak dapat menemukan lokasi di peta");
      }
    });

    return () => {
      cancelled = true;
    };
  }, [location]);

  // Initialize Leaflet map once coords are available
  useEffect(() => {
    if (!coords || !mapRef.current || leafletMap.current) return;

    let L: typeof import("leaflet");
    let map: LeafletMap;
    let marker: Marker;

    import("leaflet").then((leafletModule) => {
      L = leafletModule.default ?? leafletModule;

      // Fix default marker icon paths (common Leaflet + bundler issue)
      delete (L.Icon.Default.prototype as unknown as Record<string, unknown>)._getIconUrl;
      L.Icon.Default.mergeOptions({
        iconRetinaUrl:
          "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-icon-2x.png",
        iconUrl: "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-icon.png",
        shadowUrl:
          "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-shadow.png",
      });

      map = L.map(mapRef.current!).setView([coords.lat, coords.lon], 15);

      L.tileLayer(
        "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
        {
          attribution:
            '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
          maxZoom: 19,
        }
      ).addTo(map);

      const icon = L.divIcon({
        html: `<div style="
          width:40px;height:40px;background:#f59e0b;border-radius:50% 50% 50% 0;
          transform:rotate(-45deg);border:3px solid white;box-shadow:0 2px 8px rgba(0,0,0,0.4);
          display:flex;align-items:center;justify-content:center;
        "><div style="transform:rotate(45deg);color:white;font-size:18px;margin-left:2px;">📍</div></div>`,
        className: "",
        iconSize: [40, 40],
        iconAnchor: [20, 40],
        popupAnchor: [0, -44],
      });

      marker = L.marker([coords.lat, coords.lon], { icon }).addTo(map);
      marker.bindPopup(`<b>${projectTitle ?? "Lokasi Proyek"}</b><br>${location ?? ""}`).openPopup();

      leafletMap.current = map;
      markerRef.current = marker;
      setMapLoaded(true);
    });

    return () => {
      if (leafletMap.current) {
        leafletMap.current.remove();
        leafletMap.current = null;
        markerRef.current = null;
      }
    };
  }, [coords, location, projectTitle]);

  // If coords change (new location), update map
  useEffect(() => {
    if (!leafletMap.current || !coords) return;
    leafletMap.current.setView([coords.lat, coords.lon], 15, { animate: true });
    if (markerRef.current) {
      markerRef.current.setLatLng([coords.lat, coords.lon]);
    }
  }, [coords]);

  if (!location) {
    return (
      <div className="aspect-video rounded-2xl bg-charcoal-700/50 flex items-center justify-center border border-charcoal-600/50">
        <div className="text-center">
          <MapPin className="w-10 h-10 mx-auto mb-2 text-charcoal-600" />
          <p className="text-sm text-charcoal-500">Lokasi tidak tersedia</p>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="aspect-video rounded-2xl bg-charcoal-700/50 flex items-center justify-center border border-charcoal-600/50 animate-pulse">
        <div className="text-center">
          <Navigation className="w-8 h-8 mx-auto mb-2 text-amber-500 animate-ping" />
          <p className="text-sm text-charcoal-400">Mencari lokasi...</p>
        </div>
      </div>
    );
  }

  if (error || !coords) {
    // Fallback: static map image via OpenStreetMap tile URL
    return (
      <div className="rounded-2xl overflow-hidden border border-charcoal-600/50 bg-charcoal-800">
        <div className="relative aspect-video bg-charcoal-700 flex items-center justify-center">
          <img
            src={`https://www.openstreetmap.org/export/embed.html?bbox=106.5,-6.5,107.0,-6.0&layer=mapnik&marker=${encodeURIComponent(location ?? "")}`}
            alt={`Peta lokasi: ${location}`}
            className="w-full h-full object-cover opacity-40"
            onError={(e) => {
              (e.target as HTMLImageElement).style.display = "none";
            }}
          />
          <div className="absolute inset-0 flex items-center justify-center">
            <div className="text-center bg-charcoal-900/80 backdrop-blur-sm rounded-2xl p-6 border border-charcoal-700">
              <AlertCircle className="w-8 h-8 mx-auto mb-2 text-amber-500" />
              <p className="text-sm text-charcoal-300 mb-1">
                {error ?? "Lokasi tidak ditemukan"}
              </p>
              <p className="text-xs text-charcoal-500">{location}</p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-2xl overflow-hidden border border-charcoal-600/50 relative">
      {/* Leaflet map container */}
      <div
        ref={mapRef}
        className="aspect-video w-full z-0"
        style={{ minHeight: 280 }}
      />

      {/* Overlay info */}
      <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-charcoal-900/90 to-transparent p-4 pointer-events-none">
        <div className="flex items-center gap-2 text-sm text-white/90">
          <MapPin className="w-4 h-4 flex-shrink-0 text-amber-400" />
          <span className="truncate">{location}</span>
        </div>
      </div>

      {/* Loading overlay during map init */}
      {!mapLoaded && (
        <div className="absolute inset-0 bg-charcoal-800/80 flex items-center justify-center">
          <div className="animate-pulse text-charcoal-400 text-sm">Memuat peta...</div>
        </div>
      )}
    </div>
  );
}
