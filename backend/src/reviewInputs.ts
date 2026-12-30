function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function parseReviewInput(value: unknown): {
  shopId: string;
  rating: number;
  reviewText: string;
} | { error: string } {
  if (!isRecord(value)) return { error: "Check the review and try again." };
  if (typeof value.shopId !== "string" || !/^[0-9a-f-]{36}$/i.test(value.shopId)) {
    return { error: "Choose a valid shop." };
  }
  if (!Number.isInteger(value.rating) || (value.rating as number) < 1 || (value.rating as number) > 5) {
    return { error: "Choose a rating from 1 to 5 stars." };
  }
  if (value.reviewText !== undefined && typeof value.reviewText !== "string") {
    return { error: "Check the written review and try again." };
  }
  return {
    shopId: value.shopId,
    rating: value.rating as number,
    reviewText: typeof value.reviewText === "string" ? value.reviewText.trim().slice(0, 1000) : "",
  };
}
