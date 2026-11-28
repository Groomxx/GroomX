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
  sampleReviews?: ShopReview[];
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
    rating: 4.8,
    reviews: 326,
    sampleReviews: [
      { id: "gentlemans-review-1", customerName: "Aman", rating: 5, comment: "Friendly staff and a neat haircut." },
      { id: "gentlemans-review-2", customerName: "Rohit", rating: 5, comment: "Clean shop and a great fade." },
    ],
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
    rating: 4.6,
    reviews: 214,
    sampleReviews: [
      { id: "blade-review-1", customerName: "Karan", rating: 5, comment: "Quick service and a sharp haircut." },
      { id: "blade-review-2", customerName: "Nikhil", rating: 4, comment: "Good value and a comfortable shop." },
    ],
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
    rating: 4.7,
    reviews: 188,
    sampleReviews: [
      { id: "royal-review-1", customerName: "Arjun", rating: 5, comment: "The barber listened to exactly what I wanted." },
      { id: "royal-review-2", customerName: "Dev", rating: 4, comment: "Nice atmosphere and careful service." },
    ],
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
    rating: 4.5,
    reviews: 402,
    sampleReviews: [
      { id: "old-delhi-review-1", customerName: "Kabir", rating: 5, comment: "A classic cut and very welcoming staff." },
      { id: "old-delhi-review-2", customerName: "Vikram", rating: 4, comment: "Good haircut at a fair price." },
    ],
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
    rating: 4.9,
    reviews: 151,
    sampleReviews: [
      { id: "south-court-review-1", customerName: "Ishaan", rating: 5, comment: "Excellent service and a relaxing visit." },
      { id: "south-court-review-2", customerName: "Mihir", rating: 5, comment: "Great attention to detail." },
    ],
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
    rating: 4.8,
    reviews: 96,
    sampleReviews: [
      { id: "lotus-review-1", customerName: "Sana", rating: 5, comment: "A calm space and a lovely facial." },
      { id: "lotus-review-2", customerName: "Riya", rating: 4, comment: "Professional service and a clean room." },
    ],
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
    rating: 4.7,
    reviews: 74,
    sampleReviews: [
      { id: "stillwater-review-1", customerName: "Anaya", rating: 5, comment: "The massage was relaxing and unhurried." },
      { id: "stillwater-review-2", customerName: "Meera", rating: 4, comment: "Friendly team and a peaceful atmosphere." },
    ],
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
