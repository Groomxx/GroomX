export type DummyReview = {
  id: string;
  customerName: string;
  rating: number;
  comment: string;
  date: string;
};

export function dummyReviewsForShop(shopId: string, shopName: string): DummyReview[] {
  const seed = [...shopId].reduce((total, char) => total + char.charCodeAt(0), 0);
  const names = ["Shivam", "Arjun", "Karan", "Neha"];
  const comments = [
    "The service was professional and the staff was very welcoming.",
    "I had a smooth appointment and the shop atmosphere was excellent.",
    "The stylist listened carefully and delivered exactly what I wanted.",
    "A clean shop, friendly team, and a great overall experience.",
  ];
  return [0, 1, 2].map((index) => ({
    id: `${shopId}-dummy-${index}`,
    customerName: names[(seed + index) % names.length],
    rating: index === 2 ? 4 : 5,
    comment: `${comments[(seed + index) % comments.length]} Demo review for ${shopName}.`,
    date: `2026-11-${String(20 - index).padStart(2, "0")}`,
  }));
}
