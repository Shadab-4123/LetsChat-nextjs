"use client";

import { useEffect, useState } from "react";
import {
  Map,
  MapMarker,
  MarkerContent,
  MarkerTooltip,
  MapControls,
} from "@/components/ui/map";

type UserLocation = {
  name: string;
  latitude: number;
  longitude: number;
};

export default function UserLocationMap() {
  const [locations, setLocations] = useState<UserLocation[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/users/locations")
      .then((res) => res.json())
      .then((data) => {
        if (Array.isArray(data)) {
          setLocations(data);
        }
      })
      .catch(() => {
        // Silently fail — map will just show no markers
      })
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="relative w-full h-[600px] rounded-xl border bg-card overflow-hidden">
      <Map
        center={[78.9, 22.5]}
        zoom={3}
        className="w-full h-full"
      >
        <MapControls position="bottom-right" showZoom />
        {locations.map((user, index) => (
          <MapMarker
            key={`${user.name}-${index}`}
            longitude={user.longitude}
            latitude={user.latitude}
          >
            <MarkerContent>
              <div className="size-3 rounded-full bg-primary border-2 border-primary-foreground shadow-md" />
            </MarkerContent>
            <MarkerTooltip>{user.name}</MarkerTooltip>
          </MapMarker>
        ))}
      </Map>
      {loading && (
        <div className="absolute inset-0 flex items-center justify-center bg-card/50">
          <div className="flex gap-1">
            <span className="size-1.5 rounded-full bg-muted-foreground/60 animate-pulse" />
            <span className="size-1.5 rounded-full bg-muted-foreground/60 animate-pulse [animation-delay:150ms]" />
            <span className="size-1.5 rounded-full bg-muted-foreground/60 animate-pulse [animation-delay:300ms]" />
          </div>
        </div>
      )}
    </div>
  );
}
