import { apiRequest } from "../../../shared/api";

export type CustomerShopReview = {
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
  reviews: CustomerShopReview[];
  ownReview: CustomerShopReview | null;
};

export async function getShopReviews(
  shopId: string,
  customerToken?: string,
): Promise<ShopReviewSummary> {
  return apiRequest<ShopReviewSummary>(
    `/shops/${encodeURIComponent(shopId)}/reviews`,
    {
      headers: customerToken ? { authorization: `Bearer ${customerToken}` } : {},
    },
    {
      operation: "load shop reviews",
      fallback: "Could not load shop reviews.",
    },
  );
}

export async function submitShopReview(
  customerToken: string,
  shopId: string,
  rating: number,
  reviewText: string,
): Promise<ShopReviewSummary> {
  return apiRequest<ShopReviewSummary>(
    `/shops/${encodeURIComponent(shopId)}/reviews`,
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${customerToken}`,
      },
      body: JSON.stringify({ shopId, rating, reviewText }),
    },
    {
      operation: "submit shop review",
      fallback: "Could not save your review.",
    },
  );
}

export async function deleteShopReview(
  customerToken: string,
  shopId: string,
  reviewId: string,
): Promise<{ ok: true }> {
  return apiRequest<{ ok: true }>(
    `/shops/${encodeURIComponent(shopId)}/reviews?reviewId=${encodeURIComponent(reviewId)}`,
    {
      method: "DELETE",
      headers: { authorization: `Bearer ${customerToken}` },
    },
    {
      operation: "delete shop review",
      fallback: "Could not delete your review.",
    },
  );
}
