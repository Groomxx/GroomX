import { highlights, lookSections, professionals } from "./home";
import { categories, shops, type Category, type Shop } from "./shops";

function words(value: string): string[] {
  return value.toLowerCase().match(/[a-z0-9]+/g) ?? [];
}

/** A search matches a word that starts with it. "hair" matches "haircut", not "chair". */
export function textMatches(haystack: string, query: string): boolean {
  const parts = words(query);
  if (parts.length === 0) {
    return true;
  }
  const tokens = words(haystack);
  return parts.every((part) => tokens.some((token) => token.startsWith(part)));
}

function shopText(shop: Shop): string {
  const names = shop.categories
    .map((id) => categories.find((item) => item.id === id)?.name ?? "")
    .join(" ");
  const services = shop.services.map((service) => service.name).join(" ");
  return `${shop.name} ${shop.area} ${names} ${services}`;
}

export type HomeSearch = {
  categories: Category[];
  shops: Shop[];
  professionals: typeof professionals;
  looks: typeof lookSections;
  highlights: typeof highlights;
};

export function searchHome(query: string, shopSource: Shop[] = shops): HomeSearch {
  return {
    categories: categories.filter((category) => textMatches(`${category.name} ${category.detail}`, query)),
    shops: shopSource.filter((shop) => textMatches(shopText(shop), query)),
    professionals: professionals.filter((person) => {
      const shop = shopSource.find((item) => item.id === person.shopId);
      return shop !== undefined && textMatches(`${person.name} ${person.role} ${shopText(shop)}`, query);
    }),
    looks: lookSections
      .map((section) => ({
        ...section,
        cards: section.cards.filter(
          (card) => textMatches(card.title, query) || textMatches(section.title, query),
        ),
      }))
      .filter((section) => section.cards.length > 0),
    highlights: highlights.filter((clip) => {
      const category = categories.find((item) => item.id === clip.categoryId);
      return textMatches(`${clip.title} ${category?.name ?? ""}`, query);
    }),
  };
}
