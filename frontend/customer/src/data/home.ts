const photo = (id: string, width: number) =>
  `https://images.unsplash.com/${id}?auto=format&fit=crop&w=${width}&q=80`;

export const heroSlides = [
  {
    id: "cuts",
    image: photo("photo-1585747860715-2ba37e788b70", 1400),
    title: "20% off premium haircuts",
    categoryId: "haircut" as const,
  },
  {
    id: "quote",
    image: photo("photo-1503951914875-452162b0f3f1", 1400),
    title: "Invest in your hair. It is the crown you never take off.",
    categoryId: "haircut" as const,
  },
  {
    id: "spa",
    image: photo("photo-1540555700478-4be289fbecef", 1400),
    title: "Evening spa from ₹499",
    categoryId: "spa" as const,
  },
];

export const highlights = [
  {
    id: "hands-highlight",
    title: "Face massage",
    seconds: "0:17",
    video: "https://videos.pexels.com/video-files/9335800/9335800-sd_360_640_25fps.mp4",
    categoryId: "massage" as const,
  },
  {
    id: "gua-highlight",
    title: "Gua sha",
    seconds: "0:15",
    video: "https://videos.pexels.com/video-files/5927740/5927740-sd_360_640_25fps.mp4",
    categoryId: "spa" as const,
  },
  {
    id: "fade-highlight",
    title: "Skin fade",
    seconds: "0:20",
    video: "https://videos.pexels.com/video-files/7424085/7424085-sd_360_640_30fps.mp4",
    categoryId: "haircut" as const,
  },
  {
    id: "clipper-highlight",
    title: "Clipper work",
    seconds: "0:15",
    video: "https://videos.pexels.com/video-files/7424087/7424087-sd_360_640_30fps.mp4",
    categoryId: "haircut" as const,
  },
  {
    id: "chair-highlight",
    title: "The chair",
    seconds: "0:08",
    video: "https://videos.pexels.com/video-files/7697073/7697073-sd_640_360_30fps.mp4",
    categoryId: "beard" as const,
  },
  {
    id: "face-highlight",
    title: "Face massage",
    seconds: "0:23",
    video: "https://videos.pexels.com/video-files/9335825/9335825-sd_360_640_25fps.mp4",
    categoryId: "massage" as const,
  },
  {
    id: "spa-highlight",
    title: "Spa facial",
    seconds: "0:14",
    video: "https://videos.pexels.com/video-files/5659239/5659239-sd_640_360_30fps.mp4",
    categoryId: "spa" as const,
  },
  {
    id: "glow-highlight",
    title: "Glow treatment",
    seconds: "0:11",
    video: "https://videos.pexels.com/video-files/8204096/8204096-sd_640_360_25fps.mp4",
    categoryId: "spa" as const,
  },
];

export const professionals = [
  {
    id: "david",
    name: "David",
    role: "Master Barber",
    shopId: "gentlemans-cut",
    image: photo("photo-1500648767791-00dcc994a43e", 600),
  },
  {
    id: "sarah",
    name: "Sarah",
    role: "Color Expert",
    shopId: "south-court",
    image: photo("photo-1531123897727-8f129e1688ce", 600),
  },
  {
    id: "mike",
    name: "Mike",
    role: "Stylist",
    shopId: "royal-fade",
    image: photo("photo-1506794778202-cad84cf45f1d", 600),
  },
  {
    id: "aisha",
    name: "Aisha",
    role: "Spa Lead",
    shopId: "lotus-room",
    image: photo("photo-1544005313-94ddf0286df2", 600),
  },
];

export const shopPhotos: Record<string, string> = {
  "gentlemans-cut": photo("photo-1585747860715-2ba37e788b70", 900),
  "blade-room": photo("photo-1621605815971-fbc98d665033", 900),
  "royal-fade": photo("photo-1593702275687-f8b402bf1fb5", 900),
  "old-delhi": photo("photo-1517832606299-7ae9b720a186", 900),
  "south-court": photo("photo-1560066984-138dadb4c035", 900),
  "lotus-room": photo("photo-1540555700478-4be289fbecef", 900),
  stillwater: photo("photo-1544161515-4ab6ce6db874", 900),
};

export type LookCard = {
  id: string;
  title: string;
  price: string;
  image: string;
  categoryId: "haircut" | "beard" | "spa" | "massage";
};

export type LookSection = {
  id: string;
  title: string;
  line: string;
  cards: LookCard[];
};

export const lookSections: LookSection[] = [
  {
    id: "haircut",
    title: "Haircut",
    line: "Fades, classic cuts, and a clean finish.",
    cards: [
      {
        id: "classic",
        title: "Classic cut",
        price: "From ₹199",
        image: photo("photo-1593702275687-f8b402bf1fb5", 800),
        categoryId: "haircut",
      },
      {
        id: "fade",
        title: "Skin fade",
        price: "From ₹349",
        image: photo("photo-1621605815971-fbc98d665033", 800),
        categoryId: "haircut",
      },
      {
        id: "salon",
        title: "Salon finish",
        price: "From ₹499",
        image: photo("photo-1560066984-138dadb4c035", 800),
        categoryId: "haircut",
      },
      {
        id: "kids",
        title: "Kids cut",
        price: "From ₹199",
        image: photo("photo-1521590832167-7bcbfaa6381f", 800),
        categoryId: "haircut",
      },
      {
        id: "long-cut",
        title: "Long layers",
        price: "From ₹599",
        image: photo("photo-1595476108010-b4d1f102b1b1", 800),
        categoryId: "haircut",
      },
    ],
  },
  {
    id: "beard",
    title: "Beard",
    line: "Shape, trim, and a hot towel shave.",
    cards: [
      {
        id: "trim",
        title: "Beard trim",
        price: "From ₹99",
        image: photo("photo-1621605815971-fbc98d665033", 800),
        categoryId: "beard",
      },
      {
        id: "shave",
        title: "Hot shave",
        price: "From ₹149",
        image: photo("photo-1503951914875-452162b0f3f1", 800),
        categoryId: "beard",
      },
      {
        id: "shape",
        title: "Beard shape",
        price: "From ₹199",
        image: photo("photo-1599351431202-1e0f0137899a", 800),
        categoryId: "beard",
      },
      {
        id: "towel",
        title: "Towel finish",
        price: "From ₹249",
        image: photo("photo-1585747860715-2ba37e788b70", 800),
        categoryId: "beard",
      },
    ],
  },
  {
    id: "spa",
    title: "Spa",
    line: "Quiet rooms, steam, and a slower hour.",
    cards: [
      {
        id: "steam",
        title: "Steam ritual",
        price: "From ₹499",
        image: photo("photo-1540555700478-4be289fbecef", 800),
        categoryId: "spa",
      },
      {
        id: "glow",
        title: "Glow hour",
        price: "From ₹899",
        image: photo("photo-1544161515-4ab6ce6db874", 800),
        categoryId: "spa",
      },
      {
        id: "stones",
        title: "Stone therapy",
        price: "From ₹999",
        image: photo("photo-1515377905703-c4788e51af15", 800),
        categoryId: "spa",
      },
      {
        id: "pool",
        title: "Quiet suite",
        price: "From ₹1299",
        image: photo("photo-1507652313519-d4e9174996dd", 800),
        categoryId: "spa",
      },
    ],
  },
  {
    id: "massage",
    title: "Massage",
    line: "Head, shoulder, and a long exhale.",
    cards: [
      {
        id: "head",
        title: "Head massage",
        price: "From ₹149",
        image: photo("photo-1519823551278-64ac92734fb1", 800),
        categoryId: "massage",
      },
      {
        id: "oil",
        title: "Oil massage",
        price: "From ₹449",
        image: photo("photo-1600334129128-685c5582fd35", 800),
        categoryId: "massage",
      },
      {
        id: "shoulder",
        title: "Shoulder release",
        price: "From ₹349",
        image: photo("photo-1519824145371-296894a0daa9", 800),
        categoryId: "massage",
      },
      {
        id: "couple",
        title: "Couple hour",
        price: "From ₹1499",
        image: photo("photo-1544161515-4ab6ce6db874", 800),
        categoryId: "massage",
      },
    ],
  },
  {
    id: "facial",
    title: "Facial",
    line: "Cleanup, glow, and skin that looks rested.",
    cards: [
      {
        id: "cleanup",
        title: "Express cleanup",
        price: "From ₹399",
        image: photo("photo-1570172619644-dfd03ed5d881", 800),
        categoryId: "spa",
      },
      {
        id: "signature-facial",
        title: "Signature facial",
        price: "From ₹899",
        image: photo("photo-1616394584738-fc6e612e71b9", 800),
        categoryId: "spa",
      },
      {
        id: "gold",
        title: "Gold facial",
        price: "From ₹1299",
        image: photo("photo-1487412947147-5cebf100ffc2", 800),
        categoryId: "spa",
      },
      {
        id: "mask",
        title: "Hydra mask",
        price: "From ₹699",
        image: photo("photo-1552693673-1bf958298935", 800),
        categoryId: "spa",
      },
    ],
  },
  {
    id: "wedding",
    title: "Wedding",
    line: "The week before the ceremony, and the morning of.",
    cards: [
      {
        id: "groom",
        title: "Groom cut",
        price: "From ₹499",
        image: photo("photo-1591604466107-ec97de577aff", 800),
        categoryId: "haircut",
      },
      {
        id: "bride",
        title: "Bridal glow",
        price: "From ₹899",
        image: photo("photo-1519741497674-611481863552", 800),
        categoryId: "spa",
      },
      {
        id: "party",
        title: "Party ready",
        price: "From ₹699",
        image: photo("photo-1522337360788-8b13dee7a37e", 800),
        categoryId: "haircut",
      },
      {
        id: "mehendi",
        title: "Mehendi morning",
        price: "From ₹799",
        image: photo("photo-1583939003579-730e3918a45a", 800),
        categoryId: "spa",
      },
      {
        id: "reception",
        title: "Reception look",
        price: "From ₹999",
        image: photo("photo-1511285560929-80b456fea0bc", 800),
        categoryId: "haircut",
      },
    ],
  },
  {
    id: "color",
    title: "Color",
    line: "A richer tone, without looking overdone.",
    cards: [
      {
        id: "gloss",
        title: "Gloss",
        price: "From ₹499",
        image: photo("photo-1522337360788-8b13dee7a37e", 800),
        categoryId: "haircut",
      },
      {
        id: "highlights",
        title: "Soft highlights",
        price: "From ₹999",
        image: photo("photo-1562322140-8baeececf3df", 800),
        categoryId: "haircut",
      },
      {
        id: "balayage",
        title: "Balayage",
        price: "From ₹1499",
        image: photo("photo-1522337660859-02fbefca4702", 800),
        categoryId: "haircut",
      },
      {
        id: "root",
        title: "Root touch-up",
        price: "From ₹699",
        image: photo("photo-1634449571010-02389ed0f9b0", 800),
        categoryId: "haircut",
      },
    ],
  },
];
