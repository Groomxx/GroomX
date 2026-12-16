import { normalizeIndianPhone } from "./identity.ts";

export type ProfileNameUpdate = {
  firstName: string;
  secondName: string;
  lastName: string;
};

export type PartnerShopProfileUpdate = {
  name: string;
  description: string;
  phone: string;
  address: string;
  area: string;
  city: string;
  state: string;
  postalCode: string;
  openingHours: {
    day: string;
    open: boolean;
    opensAt: string | null;
    closesAt: string | null;
  }[];
};

export type ProfileInputResult<T> = { value: T } | { error: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function containsOnly(value: Record<string, unknown>, fields: string[]): boolean {
  return Object.keys(value).every((field) => fields.includes(field));
}

function containsOnlyStrings<const Fields extends readonly string[]>(
  value: Record<string, unknown>,
  fields: Fields,
): value is Record<Fields[number], string> {
  return containsOnly(value, [...fields]) && fields.every((field) => typeof value[field] === "string");
}

export function parseProfileNameUpdate(value: unknown): ProfileInputResult<ProfileNameUpdate> {
  const fields = ["firstName", "secondName", "lastName"];
  if (
    !isRecord(value) ||
    !containsOnly(value, fields) ||
    typeof value.firstName !== "string" ||
    typeof value.lastName !== "string" ||
    (value.secondName !== undefined && typeof value.secondName !== "string")
  ) {
    return { error: "Enter your first and last name." };
  }

  const firstName = value.firstName.trim();
  const secondName = typeof value.secondName === "string" ? value.secondName.trim() : "";
  const lastName = value.lastName.trim();
  if (
    firstName.length < 2 ||
    firstName.length > 80 ||
    secondName.length > 80 ||
    lastName.length < 2 ||
    lastName.length > 80
  ) {
    return { error: "Names must be between 2 and 80 characters." };
  }

  return { value: { firstName, secondName, lastName } };
}

export function parsePartnerShopProfileUpdate(value: unknown): ProfileInputResult<PartnerShopProfileUpdate> {
  const fields = ["name", "description", "phone", "address", "area", "city", "state", "postalCode", "openingHours"];
  if (
    !isRecord(value) ||
    !containsOnly(value, fields) ||
    typeof value.openingHours !== "object" ||
    !Array.isArray(value.openingHours)
  ) {
    return { error: "Check the shop details and try again." };
  }

  if (
    typeof value.name !== "string" ||
    typeof value.description !== "string" ||
    typeof value.phone !== "string" ||
    typeof value.address !== "string" ||
    typeof value.area !== "string" ||
    typeof value.city !== "string" ||
    typeof value.state !== "string" ||
    typeof value.postalCode !== "string"
  ) {
    return { error: "Check the shop details and try again." };
  }

  const update = {
    name: value.name.trim(),
    description: value.description.trim(),
    phone: normalizeIndianPhone(value.phone),
    address: value.address.trim(),
    area: value.area.trim(),
    city: value.city.trim(),
    state: value.state.trim(),
    postalCode: value.postalCode.replace(/\D/g, ""),
    openingHours: value.openingHours as PartnerShopProfileUpdate["openingHours"],
  };
  const weekdays = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
  const timePattern = /^([01]\d|2[0-3]):[0-5]\d$/;
  if (
    update.openingHours.length !== 7 ||
    !update.openingHours.every((hours, index) =>
      isRecord(hours) &&
      hours.day === weekdays[index] &&
      typeof hours.open === "boolean" &&
      (hours.opensAt === null || (typeof hours.opensAt === "string" && timePattern.test(hours.opensAt))) &&
      (hours.closesAt === null || (typeof hours.closesAt === "string" && timePattern.test(hours.closesAt))) &&
      (!hours.open || (
        typeof hours.opensAt === "string" &&
        typeof hours.closesAt === "string" &&
        hours.opensAt < hours.closesAt
      )),
    )
  ) {
    return { error: "Enter valid opening and closing times for all seven days." };
  }
  if (
    update.name.length < 2 ||
    update.name.length > 100 ||
    update.description.length > 1000 ||
    !/^[6-9]\d{9}$/.test(update.phone) ||
    update.address.length < 5 ||
    update.address.length > 200 ||
    update.area.length < 2 ||
    update.area.length > 80 ||
    update.city.length < 2 ||
    update.city.length > 80 ||
    update.state.length < 2 ||
    update.state.length > 80 ||
    !/^\d{6}$/.test(update.postalCode)
  ) {
    return { error: "Enter a shop name and valid full address, including a 6-digit PIN code." };
  }

  return { value: update };
}

export function parseCustomerProfilePhotoPath(
  customerId: string,
  value: unknown,
): ProfileInputResult<string> {
  if (typeof value !== "string") {
    return { error: "Choose a profile photo and try again." };
  }
  const [ownerFolder, fileName, ...extra] = value.split("/");
  if (
    ownerFolder !== `customer-${customerId}` ||
    extra.length > 0 ||
    !/^avatar-[A-Za-z0-9_-]+\.(jpg|jpeg|png|webp)$/i.test(fileName ?? "")
  ) {
    return { error: "The selected profile photo is not valid." };
  }
  return { value };
}
