import { apiRequest } from "../../../shared/api";
import type { CategoryId, Service, Shop, ShopOpeningHours } from "./shops";

type PartnerShop = {
  id: string;
  name: string;
  description: string;
  area: string;
  city: string;
  state: string;
  address: string;
  postalCode: string;
  category: string;
  priceFrom: number;
  photoUrl: string | null;
  latitude: number;
  longitude: number;
  services: Service[];
  openingHours: ShopOpeningHours[];
};

const categoryIds: CategoryId[] = ["haircut", "beard", "spa", "massage"];

function isCategoryId(value: string): value is CategoryId {
  return categoryIds.some((categoryId) => categoryId === value);
}

function toShop(partnerShop: PartnerShop): Shop {
  if (!isCategoryId(partnerShop.category)) {
    throw new Error(`Unknown shop category: ${partnerShop.category}`);
  }

  return {
    id: partnerShop.id,
    name: partnerShop.name,
    area: partnerShop.area,
    description: partnerShop.description,
    city: partnerShop.city,
    state: partnerShop.state,
    address: partnerShop.address,
    postalCode: partnerShop.postalCode,
    rating: 0,
    reviews: 0,
    priceFrom: partnerShop.priceFrom,
    categories: [partnerShop.category],
    services: partnerShop.services,
    openingHours: partnerShop.openingHours,
    photoUrl: partnerShop.photoUrl,
    latitude: partnerShop.latitude,
    longitude: partnerShop.longitude,
  };
}

export async function getVerifiedShops(): Promise<Shop[]> {
  const payload = await apiRequest<{ shops?: PartnerShop[] }>("/shops", {}, {
    operation: "load verified shops",
    fallback: "Could not load shops. Please try again.",
  });
  if (!Array.isArray(payload.shops)) {
    throw new Error("Could not load shops. Please try again.");
  }

  return payload.shops.map(toShop);
}
