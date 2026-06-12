import { create } from "zustand";

export type Coordinates = {
  latitude: number;
  longitude: number;
  label?: string;
};

type LocationState = {
  coordinates: Coordinates | null;
  permissionDenied: boolean;
  setCoordinates: (coordinates: Coordinates) => void;
  setPermissionDenied: (permissionDenied: boolean) => void;
};

export const useLocationStore = create<LocationState>((set) => ({
  coordinates: null,
  permissionDenied: false,
  setCoordinates: (coordinates) => set({ coordinates, permissionDenied: false }),
  setPermissionDenied: (permissionDenied) => set({ permissionDenied })
}));
