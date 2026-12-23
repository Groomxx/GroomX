export type CategoryId = "haircut" | "beard" | "spa" | "massage";

export type Category = {
  id: CategoryId;
  name: string;
  priceFrom: number;
  detail: string;
  tone: string;
};

export type Service = {
  id: string;
  name: string;
  minutes: number;
  price: number;
  audiences?: ServiceAudience[];
};

export type ServiceAudience = "men" | "women" | "children";

export type ShopOpeningHours = {
  day: string;
  open: boolean;
  opensAt: string | null;
  closesAt: string | null;
};

export type ShopReview = {
  id: string;
  customerName: string;
  rating: number;
  comment: string;
};

export type Shop = {
  id: string;
  name: string;
  area: string;
  description?: string;
  city?: string;
  state?: string;
  address?: string;
  postalCode?: string;
  latitude?: number | null;
  longitude?: number | null;
  rating: number;
  reviews: number;
  priceFrom: number;
  categories: CategoryId[];
  services: Service[];
  openingHours?: ShopOpeningHours[];
  photoUrl?: string | null;
  isDemo?: boolean;
};

export const categories: Category[] = [
  {
    id: "haircut",
    name: "Haircut",
    priceFrom: 199,
    detail: "Fades, classic cuts, and kids cuts at listed shops.",
    tone: "#1C1917",
  },
  {
    id: "beard",
    name: "Beard",
    priceFrom: 99,
    detail: "Trim, shape, and a clean shave before you leave.",
    tone: "#3E463C",
  },
  {
    id: "spa",
    name: "Spa",
    priceFrom: 399,
    detail: "Facials and quiet rooms for a longer appointment.",
    tone: "#1F6B4A",
  },
  {
    id: "massage",
    name: "Massage",
    priceFrom: 149,
    detail: "Head and shoulder massage at the same chair.",
    tone: "#6B4632",
  },
];

export const shops: Shop[] = [
  {
    id: "gentlemans-cut",
    name: "The Gentleman's Cut",
    area: "Connaught Place",
    rating: 0,
    reviews: 0,
    priceFrom: 299,
    categories: ["haircut", "beard"],
    services: [
      { id: "haircut", name: "Haircut", minutes: 30, price: 299 },
      { id: "beard", name: "Beard trim", minutes: 20, price: 149 },
      { id: "hair-beard", name: "Haircut and beard", minutes: 45, price: 399 },
    ],
  },
  {
    id: "blade-room",
    name: "Blade Room",
    area: "Karol Bagh",
    rating: 0,
    reviews: 0,
    priceFrom: 249,
    categories: ["haircut"],
    services: [
      { id: "haircut", name: "Haircut", minutes: 25, price: 249 },
      { id: "shave", name: "Hot shave", minutes: 30, price: 199 },
      { id: "kids", name: "Kids haircut", minutes: 20, price: 199, audiences: ["children"] },
    ],
  },
  {
    id: "royal-fade",
    name: "Royal Fade",
    area: "Saket",
    rating: 0,
    reviews: 0,
    priceFrom: 349,
    categories: ["haircut", "beard", "massage"],
    services: [
      { id: "fade", name: "Fade haircut", minutes: 40, price: 349 },
      { id: "beard", name: "Beard styling", minutes: 25, price: 199 },
      { id: "head-massage", name: "Head massage", minutes: 15, price: 149 },
    ],
  },
  {
    id: "old-delhi",
    name: "Old Delhi Barber Co.",
    area: "Chandni Chowk",
    rating: 0,
    reviews: 0,
    priceFrom: 199,
    categories: ["haircut", "beard"],
    services: [
      { id: "haircut", name: "Haircut", minutes: 25, price: 199 },
      { id: "shave", name: "Classic shave", minutes: 20, price: 99 },
      { id: "hair-shave", name: "Haircut and shave", minutes: 40, price: 249 },
    ],
  },
  {
    id: "south-court",
    name: "South Court Grooming",
    area: "Hauz Khas",
    rating: 0,
    reviews: 0,
    priceFrom: 399,
    categories: ["haircut", "beard", "spa"],
    services: [
      { id: "signature", name: "Signature cut", minutes: 45, price: 499 },
      { id: "beard", name: "Beard trim", minutes: 20, price: 249 },
      { id: "facial", name: "Cleanup facial", minutes: 30, price: 399 },
    ],
  },
  {
    id: "lotus-room",
    name: "Lotus Room",
    area: "Defence Colony",
    rating: 0,
    reviews: 0,
    priceFrom: 499,
    categories: ["spa", "massage"],
    services: [
      { id: "facial", name: "Signature facial", minutes: 50, price: 899 },
      { id: "massage", name: "Relax massage", minutes: 45, price: 699 },
      { id: "express", name: "Express cleanup", minutes: 25, price: 499 },
    ],
  },
  {
    id: "stillwater",
    name: "Stillwater Studio",
    area: "Vasant Kunj",
    rating: 0,
    reviews: 0,
    priceFrom: 349,
    categories: ["massage", "spa"],
    services: [
      { id: "head", name: "Head massage", minutes: 20, price: 349 },
      { id: "shoulder", name: "Shoulder massage", minutes: 30, price: 449 },
      { id: "steam", name: "Steam and massage", minutes: 50, price: 799 },
    ],
  },
];

export function shopsInCategory(categoryId: CategoryId): Shop[] {
  return shops.filter((shop) => shop.categories.includes(categoryId));
}

export function formatRupees(amount: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: Number.isInteger(amount) ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(amount);
}
