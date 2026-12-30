import { supabase } from "./supabase.ts";
import { parseReviewInput } from "./reviewInputs.ts";

export { parseReviewInput } from "./reviewInputs.ts";

export type ShopReview = {
  id: string;
  customerId: string;
  customerName: string;
  rating: number;
  reviewText: string;
  createdAt: string;
  updatedAt: string;
};

export type ShopReviewSummary = {
  averageRating: number;
  reviewCount: number;
  reviews: ShopReview[];
  ownReview: ShopReview | null;
};



async function getCustomerId(authUserId: string): Promise<string | null> {
  const { data, error } = await supabase
    .from("users")
    .select("id")
    .eq("supabase_auth_user_id", authUserId)
    .maybeSingle();
  if (error) throw new Error("Could not identify the customer account.");
  return data?.id ?? null;
}

async function verifyVerifiedShop(shopId: string): Promise<void> {
  const { data, error } = await supabase
    .from("partner_shops")
    .select("id")
    .eq("id", shopId)
    .eq("verification_status", "verified")
    .maybeSingle();
  if (error) throw new Error("Could not verify the shop.");
  if (!data) throw new Error("This shop is not available for reviews.");
}

export async function getShopReviews(
  shopId: string,
  authUserId?: string,
): Promise<ShopReviewSummary> {
  await verifyVerifiedShop(shopId);
  const { data, error } = await supabase
    .from("shop_reviews")
    .select("id, customer_id, rating, review_text, created_at, updated_at")
    .eq("shop_id", shopId)
    .order("created_at", { ascending: false });
  if (error) throw new Error("Could not load shop reviews.");

  const rows = data ?? [];
  const customerIds = [...new Set(rows.map((row) => row.customer_id))];
  const names = new Map<string, string>();
  if (customerIds.length > 0) {
    const { data: customers, error: customerError } = await supabase
      .from("users")
      .select("id, first_name, second_name, last_name")
      .in("id", customerIds);
    if (customerError) throw new Error("Could not load review customers.");
    for (const customer of customers ?? []) {
      names.set(
        customer.id,
        [customer.first_name, customer.second_name, customer.last_name]
          .filter((part): part is string => typeof part === "string" && part.trim().length > 0)
          .join(" ") || "GroomX customer",
      );
    }
  }

  let ownCustomerId: string | null = null;
  if (authUserId) {
    ownCustomerId = await getCustomerId(authUserId);
  }
  const reviews: ShopReview[] = rows.map((row) => ({
    id: row.id,
    customerId: row.customer_id,
    customerName: names.get(row.customer_id) ?? "GroomX customer",
    rating: row.rating,
    reviewText: row.review_text ?? "",
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }));
  const reviewCount = reviews.length;
  const averageRating = reviewCount
    ? reviews.reduce((total, review) => total + review.rating, 0) / reviewCount
    : 0;
  const ownReview = ownCustomerId
    ? reviews.find((review) => review.customerId === ownCustomerId) ?? null
    : null;
  return { averageRating, reviewCount, reviews, ownReview };
}

export async function upsertShopReview(
  authUserId: string,
  input: { shopId: string; rating: number; reviewText: string },
): Promise<ShopReviewSummary> {
  await verifyVerifiedShop(input.shopId);
  const customerId = await getCustomerId(authUserId);
  if (!customerId) throw new Error("Only customer accounts can submit shop reviews.");
  const { data, error } = await supabase
    .from("shop_reviews")
    .upsert({
      shop_id: input.shopId,
      customer_id: customerId,
      rating: input.rating,
      review_text: input.reviewText || null,
    }, { onConflict: "shop_id,customer_id" })
    .select("id")
    .maybeSingle();
  if (error) {
    if (error.code === "23514") throw new Error("Choose a rating from 1 to 5 stars.");
    throw new Error("Could not save the shop review.");
  }
  if (!data) throw new Error("Could not save the shop review.");
  return getShopReviews(input.shopId, authUserId);
}

export async function deleteShopReview(
  authUserId: string,
  reviewId: string,
): Promise<void> {
  const customerId = await getCustomerId(authUserId);
  if (!customerId) throw new Error("Only customer accounts can delete shop reviews.");
  const { data, error } = await supabase
    .from("shop_reviews")
    .delete()
    .eq("id", reviewId)
    .eq("customer_id", customerId)
    .select("id")
    .maybeSingle();
  if (error) throw new Error("Could not delete the shop review.");
  if (!data) throw new Error("This review was not found for your account.");
}

