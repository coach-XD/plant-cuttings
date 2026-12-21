export const MAX_PHOTOS_PER_PLANT = 5;

export type PlantPhoto = {
  id: string;
  sortOrder: number;
  isCover: boolean;
  url: string;
};

export type PublicPlant = {
  id: string;
  name: string;
  scientificName: string;
  description: string;
  cuttingLimit: number | null;
  requestCount: number;
  remaining: number | null;
  claimed: boolean;
  photos: PlantPhoto[];
};

export type AdminPlant = PublicPlant & {
  visible: boolean;
  isSample: boolean;
};

export type RequestItem = {
  plantId: string;
  plantName: string;
};

export type CuttingRequest = {
  id: string;
  friendName: string;
  note: string;
  fulfilled: boolean;
  isSample: boolean;
  createdAt: string;
  plants: RequestItem[];
};
