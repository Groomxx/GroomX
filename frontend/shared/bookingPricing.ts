export type BookingPriceBreakdown = {
  partnerPricePaise: number;
  platformFeePaise: number;
  customerTotalPaise: number;
};

const platformFeeBasisPoints = 3000;
const basisPointsPerWhole = 10000;

export function getBookingPriceBreakdown(partnerPricePaise: number): BookingPriceBreakdown {
  if (
    !Number.isSafeInteger(partnerPricePaise) ||
    partnerPricePaise < 0 ||
    partnerPricePaise > Math.floor((Number.MAX_SAFE_INTEGER - 5000) / platformFeeBasisPoints)
  ) {
    throw new RangeError("The partner price must be a non-negative amount in whole paise.");
  }

  const platformFeePaise = Math.floor(
    (partnerPricePaise * platformFeeBasisPoints + basisPointsPerWhole / 2) /
      basisPointsPerWhole,
  );
  return {
    partnerPricePaise,
    platformFeePaise,
    customerTotalPaise: partnerPricePaise + platformFeePaise,
  };
}

export function getBookingPriceBreakdownFromRupees(partnerPriceRupees: number): BookingPriceBreakdown {
  if (!Number.isSafeInteger(partnerPriceRupees) || partnerPriceRupees < 0) {
    throw new RangeError("The partner price must be a non-negative whole-rupee amount.");
  }
  return getBookingPriceBreakdown(partnerPriceRupees * 100);
}
