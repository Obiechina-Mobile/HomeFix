export type AccountStatus = "active" | "suspended";
export type VerificationStatus =
  | "pending"
  | "approved"
  | "rejected"
  | "not_submitted";

export type DemoProvider = {
  id: string;
  name: string;
  businessName: string;
  category: string;
  location: string;
  phone: string;
  email: string;
  accountStatus: AccountStatus;
  verificationStatus: VerificationStatus;
  joinedAt: string;
  yearsExperience: number;
  serviceArea: string;
  about: string;
  services: string[];
  portfolio: { title: string; description: string }[];
};

export type DemoVerificationRequest = {
  id: string;
  providerId: string;
  submittedAt: string;
  documentType: string;
  status: Exclude<VerificationStatus, "not_submitted">;
  rejectionReason?: string;
};

export type DemoCustomer = {
  id: string;
  name: string;
  email: string;
  phone: string;
  location: string;
  accountStatus: AccountStatus;
  joinedAt: string;
};

export type BookingStatus =
  | "pending"
  | "confirmed"
  | "in_progress"
  | "completed"
  | "cancelled";

export type DemoBooking = {
  id: string;
  customerId: string;
  providerId: string;
  service: string;
  bookingDate: string;
  amount: number;
  status: BookingStatus;
};

export type DemoServiceCategory = {
  id: string;
  name: string;
  description: string;
  isActive: boolean;
};

export type DemoReview = {
  id: string;
  customerId: string;
  providerId: string;
  bookingId: string;
  rating: number;
  comment: string;
  submittedAt: string;
  isVisible: boolean;
};

export type ComplaintStatus = "pending" | "under_review" | "resolved";

export type DemoComplaint = {
  id: string;
  customerId: string;
  providerId: string;
  bookingId: string;
  reason: string;
  submittedAt: string;
  status: ComplaintStatus;
  adminNotes: string;
};

export const bookingStatusTransitions: Record<
  BookingStatus,
  readonly BookingStatus[]
> = {
  pending: ["confirmed", "cancelled"],
  confirmed: ["in_progress", "cancelled"],
  in_progress: ["completed", "cancelled"],
  completed: [],
  cancelled: [],
};

export const demoProviders: DemoProvider[] = [
  {
    id: "provider-1001",
    name: "Amina Wanjiku",
    businessName: "BrightNest Home Care",
    category: "Cleaning",
    location: "Westlands, Nairobi",
    phone: "+254 700 000 101",
    email: "amina@brightnest.example",
    accountStatus: "active",
    verificationStatus: "approved",
    joinedAt: "2026-08-12",
    yearsExperience: 7,
    serviceArea: "Nairobi County",
    about:
      "A home-care team focused on dependable recurring and move-in cleaning services.",
    services: ["Home cleaning", "Move-in cleaning", "Deep cleaning"],
    portfolio: [
      {
        title: "Apartment refresh",
        description: "Demo portfolio image placeholder",
      },
      {
        title: "Move-in preparation",
        description: "Demo portfolio image placeholder",
      },
    ],
  },
  {
    id: "provider-1002",
    name: "Brian Kamau",
    businessName: "FixRight Home Repairs",
    category: "General repairs",
    location: "Kilimani, Nairobi",
    phone: "+254 700 000 102",
    email: "brian@fixright.example",
    accountStatus: "active",
    verificationStatus: "pending",
    joinedAt: "2026-10-28",
    yearsExperience: 9,
    serviceArea: "Nairobi and Kiambu",
    about:
      "A small repair service handling practical household fixes and maintenance.",
    services: ["Door repairs", "Fixture installation", "General maintenance"],
    portfolio: [
      {
        title: "Kitchen fixture update",
        description: "Demo portfolio image placeholder",
      },
      {
        title: "Interior door repair",
        description: "Demo portfolio image placeholder",
      },
    ],
  },
  {
    id: "provider-1003",
    name: "Neema Otieno",
    businessName: "Coastline Painting Studio",
    category: "Painting",
    location: "Nyali, Mombasa",
    phone: "+254 700 000 103",
    email: "neema@coastlinepaint.example",
    accountStatus: "active",
    verificationStatus: "rejected",
    joinedAt: "2026-09-06",
    yearsExperience: 6,
    serviceArea: "Mombasa County",
    about:
      "A residential painting team offering interior refreshes and careful finishing.",
    services: ["Interior painting", "Wall preparation", "Colour consultation"],
    portfolio: [
      {
        title: "Living room refresh",
        description: "Demo portfolio image placeholder",
      },
      {
        title: "Bedroom repaint",
        description: "Demo portfolio image placeholder",
      },
    ],
  },
  {
    id: "provider-1004",
    name: "David Njoroge",
    businessName: "PipeCare Plumbing",
    category: "Plumbing",
    location: "Milimani, Nakuru",
    phone: "+254 700 000 104",
    email: "david@pipecare.example",
    accountStatus: "active",
    verificationStatus: "pending",
    joinedAt: "2026-11-02",
    yearsExperience: 11,
    serviceArea: "Nakuru County",
    about:
      "A local plumbing service for routine maintenance and residential installations.",
    services: ["Leak repairs", "Tap installation", "Drain maintenance"],
    portfolio: [
      {
        title: "Bathroom fitting",
        description: "Demo portfolio image placeholder",
      },
      {
        title: "Kitchen tap replacement",
        description: "Demo portfolio image placeholder",
      },
    ],
  },
  {
    id: "provider-1005",
    name: "Faith Achieng",
    businessName: "SparkSafe Electrical",
    category: "Electrical",
    location: "Kisumu Central, Kisumu",
    phone: "+254 700 000 105",
    email: "faith@sparksafe.example",
    accountStatus: "active",
    verificationStatus: "approved",
    joinedAt: "2026-07-19",
    yearsExperience: 8,
    serviceArea: "Kisumu County",
    about:
      "A residential electrical service for installations, repairs, and inspections.",
    services: ["Light installation", "Socket replacement", "Safety checks"],
    portfolio: [
      {
        title: "Lighting installation",
        description: "Demo portfolio image placeholder",
      },
      {
        title: "Home safety check",
        description: "Demo portfolio image placeholder",
      },
    ],
  },
  {
    id: "provider-1006",
    name: "Kevin Kiptoo",
    businessName: "GreenPath Garden Care",
    category: "Landscaping",
    location: "Eldoret, Uasin Gishu",
    phone: "+254 700 000 106",
    email: "kevin@greenpath.example",
    accountStatus: "suspended",
    verificationStatus: "not_submitted",
    joinedAt: "2026-10-14",
    yearsExperience: 5,
    serviceArea: "Uasin Gishu County",
    about:
      "A garden-care business providing seasonal upkeep and small outdoor improvements.",
    services: ["Garden maintenance", "Hedge trimming", "Planting"],
    portfolio: [
      {
        title: "Garden tidy-up",
        description: "Demo portfolio image placeholder",
      },
      {
        title: "Pathside planting",
        description: "Demo portfolio image placeholder",
      },
    ],
  },
  {
    id: "provider-1007",
    name: "Lydia Hassan",
    businessName: "ClearView Window Care",
    category: "Cleaning",
    location: "Bamburi, Mombasa",
    phone: "+254 700 000 107",
    email: "lydia@clearview.example",
    accountStatus: "active",
    verificationStatus: "pending",
    joinedAt: "2026-11-04",
    yearsExperience: 4,
    serviceArea: "Mombasa County",
    about:
      "A window and exterior-care service for homes and small residential buildings.",
    services: ["Window cleaning", "Screen cleaning", "Exterior glass care"],
    portfolio: [
      {
        title: "Window care visit",
        description: "Demo portfolio image placeholder",
      },
      {
        title: "Balcony glass clean",
        description: "Demo portfolio image placeholder",
      },
    ],
  },
  {
    id: "provider-1008",
    name: "Samuel Mwangi",
    businessName: "SolidForm Carpentry",
    category: "Carpentry",
    location: "Thika, Kiambu",
    phone: "+254 700 000 108",
    email: "samuel@solidform.example",
    accountStatus: "active",
    verificationStatus: "pending",
    joinedAt: "2026-11-08",
    yearsExperience: 10,
    serviceArea: "Kiambu County",
    about:
      "A carpentry workshop creating practical storage and doing in-home wood repairs.",
    services: ["Cabinet repairs", "Shelving", "Door and frame repairs"],
    portfolio: [
      {
        title: "Custom storage",
        description: "Demo portfolio image placeholder",
      },
      {
        title: "Woodwork repair",
        description: "Demo portfolio image placeholder",
      },
    ],
  },
];

export const demoServiceCategories: DemoServiceCategory[] = [
  {
    id: "category-5001",
    name: "Cleaning",
    description:
      "Home, deep, move-in, and window cleaning services for residential customers.",
    isActive: true,
  },
  {
    id: "category-5002",
    name: "General repairs",
    description:
      "Everyday household repairs, fixture installation, and routine maintenance.",
    isActive: true,
  },
  {
    id: "category-5003",
    name: "Painting",
    description:
      "Interior painting, wall preparation, and residential finishing work.",
    isActive: true,
  },
  {
    id: "category-5004",
    name: "Plumbing",
    description:
      "Leak repairs, plumbing fixtures, and residential drain maintenance.",
    isActive: true,
  },
  {
    id: "category-5005",
    name: "Electrical",
    description:
      "Residential electrical installation, repairs, and safety inspections.",
    isActive: true,
  },
  {
    id: "category-5006",
    name: "Landscaping",
    description:
      "Garden maintenance, planting, and small outdoor improvements.",
    isActive: true,
  },
  {
    id: "category-5007",
    name: "Carpentry",
    description:
      "Wood repairs, shelving, storage, and residential carpentry work.",
    isActive: true,
  },
];

export const demoVerificationRequests: DemoVerificationRequest[] = [
  {
    id: "verification-2001",
    providerId: "provider-1002",
    submittedAt: "2026-11-15",
    documentType: "National identity card",
    status: "pending",
  },
  {
    id: "verification-2002",
    providerId: "provider-1004",
    submittedAt: "2026-11-13",
    documentType: "Driver licence",
    status: "pending",
  },
  {
    id: "verification-2003",
    providerId: "provider-1007",
    submittedAt: "2026-11-12",
    documentType: "Passport",
    status: "pending",
  },
  {
    id: "verification-2004",
    providerId: "provider-1008",
    submittedAt: "2026-11-16",
    documentType: "National identity card",
    status: "pending",
  },
  {
    id: "verification-2005",
    providerId: "provider-1001",
    submittedAt: "2026-11-03",
    documentType: "Driver licence",
    status: "approved",
  },
  {
    id: "verification-2006",
    providerId: "provider-1005",
    submittedAt: "2026-11-10",
    documentType: "Passport",
    status: "approved",
  },
  {
    id: "verification-2007",
    providerId: "provider-1003",
    submittedAt: "2026-11-05",
    documentType: "National identity card",
    status: "rejected",
    rejectionReason: "Demo reason: please provide a clearer placeholder image.",
  },
];

export const demoCustomers: DemoCustomer[] = [
  {
    id: "customer-3001",
    name: "Winnie Muthoni",
    email: "winnie.muthoni@example.test",
    phone: "+254 711 000 201",
    location: "Westlands, Nairobi",
    accountStatus: "active",
    joinedAt: "2026-07-14",
  },
  {
    id: "customer-3002",
    name: "George Ouma",
    email: "george.ouma@example.test",
    phone: "+254 711 000 202",
    location: "Kisumu Central, Kisumu",
    accountStatus: "active",
    joinedAt: "2026-08-03",
  },
  {
    id: "customer-3003",
    name: "Miriam Wekesa",
    email: "miriam.wekesa@example.test",
    phone: "+254 711 000 203",
    location: "Thika, Kiambu",
    accountStatus: "active",
    joinedAt: "2026-08-26",
  },
  {
    id: "customer-3004",
    name: "Daniel Kariuki",
    email: "daniel.kariuki@example.test",
    phone: "+254 711 000 204",
    location: "Nakuru Town, Nakuru",
    accountStatus: "suspended",
    joinedAt: "2026-09-11",
  },
  {
    id: "customer-3005",
    name: "Salma Abdalla",
    email: "salma.abdalla@example.test",
    phone: "+254 711 000 205",
    location: "Nyali, Mombasa",
    accountStatus: "active",
    joinedAt: "2026-09-19",
  },
  {
    id: "customer-3006",
    name: "Peter Maina",
    email: "peter.maina@example.test",
    phone: "+254 711 000 206",
    location: "Kilimani, Nairobi",
    accountStatus: "active",
    joinedAt: "2026-09-30",
  },
  {
    id: "customer-3007",
    name: "Grace Atieno",
    email: "grace.atieno@example.test",
    phone: "+254 711 000 207",
    location: "Eldoret, Uasin Gishu",
    accountStatus: "active",
    joinedAt: "2026-10-04",
  },
  {
    id: "customer-3008",
    name: "James Barasa",
    email: "james.barasa@example.test",
    phone: "+254 711 000 208",
    location: "Bamburi, Mombasa",
    accountStatus: "suspended",
    joinedAt: "2026-10-13",
  },
  {
    id: "customer-3009",
    name: "Leah Chebet",
    email: "leah.chebet@example.test",
    phone: "+254 711 000 209",
    location: "Milimani, Nakuru",
    accountStatus: "active",
    joinedAt: "2026-10-21",
  },
  {
    id: "customer-3010",
    name: "Michael Kamau",
    email: "michael.kamau@example.test",
    phone: "+254 711 000 210",
    location: "Ruiru, Kiambu",
    accountStatus: "active",
    joinedAt: "2026-10-29",
  },
  {
    id: "customer-3011",
    name: "Zawadi Hassan",
    email: "zawadi.hassan@example.test",
    phone: "+254 711 000 211",
    location: "Mombasa Island, Mombasa",
    accountStatus: "active",
    joinedAt: "2026-11-02",
  },
  {
    id: "customer-3012",
    name: "Eric Mutua",
    email: "eric.mutua@example.test",
    phone: "+254 711 000 212",
    location: "Kisumu Central, Kisumu",
    accountStatus: "active",
    joinedAt: "2026-11-09",
  },
];

export const demoBookings: DemoBooking[] = [
  {
    id: "booking-4001",
    customerId: "customer-3001",
    providerId: "provider-1001",
    service: "Deep home cleaning",
    bookingDate: "2026-09-16",
    amount: 8500,
    status: "completed",
  },
  {
    id: "booking-4002",
    customerId: "customer-3002",
    providerId: "provider-1004",
    service: "Kitchen tap replacement",
    bookingDate: "2026-09-22",
    amount: 6200,
    status: "completed",
  },
  {
    id: "booking-4003",
    customerId: "customer-3003",
    providerId: "provider-1005",
    service: "Lighting installation",
    bookingDate: "2026-10-02",
    amount: 7400,
    status: "completed",
  },
  {
    id: "booking-4004",
    customerId: "customer-3004",
    providerId: "provider-1002",
    service: "Interior door repair",
    bookingDate: "2026-10-07",
    amount: 5300,
    status: "completed",
  },
  {
    id: "booking-4005",
    customerId: "customer-3005",
    providerId: "provider-1003",
    service: "Bedroom repaint",
    bookingDate: "2026-10-12",
    amount: 12800,
    status: "completed",
  },
  {
    id: "booking-4006",
    customerId: "customer-3006",
    providerId: "provider-1006",
    service: "Garden maintenance",
    bookingDate: "2026-10-20",
    amount: 4800,
    status: "completed",
  },
  {
    id: "booking-4007",
    customerId: "customer-3007",
    providerId: "provider-1007",
    service: "Window cleaning",
    bookingDate: "2026-10-28",
    amount: 3900,
    status: "completed",
  },
  {
    id: "booking-4008",
    customerId: "customer-3008",
    providerId: "provider-1008",
    service: "Custom shelving installation",
    bookingDate: "2026-11-04",
    amount: 9500,
    status: "completed",
  },
  {
    id: "booking-4009",
    customerId: "customer-3009",
    providerId: "provider-1004",
    service: "Bathroom leak repair",
    bookingDate: "2026-11-19",
    amount: 5800,
    status: "confirmed",
  },
  {
    id: "booking-4010",
    customerId: "customer-3010",
    providerId: "provider-1001",
    service: "Move-in cleaning",
    bookingDate: "2026-11-21",
    amount: 11200,
    status: "confirmed",
  },
  {
    id: "booking-4011",
    customerId: "customer-3011",
    providerId: "provider-1005",
    service: "Electrical safety inspection",
    bookingDate: "2026-11-24",
    amount: 6700,
    status: "pending",
  },
  {
    id: "booking-4012",
    customerId: "customer-3012",
    providerId: "provider-1003",
    service: "Living room wall refresh",
    bookingDate: "2026-11-18",
    amount: 14600,
    status: "cancelled",
  },
  {
    id: "booking-4013",
    customerId: "customer-3002",
    providerId: "provider-1002",
    service: "Fixture installation",
    bookingDate: "2026-11-16",
    amount: 4200,
    status: "in_progress",
  },
  {
    id: "booking-4014",
    customerId: "customer-3005",
    providerId: "provider-1008",
    service: "Cabinet door adjustment",
    bookingDate: "2026-11-17",
    amount: 3600,
    status: "in_progress",
  },
];

export const demoReviews: DemoReview[] = [
  {
    id: "review-6001",
    customerId: "customer-3001",
    providerId: "provider-1001",
    bookingId: "booking-4001",
    rating: 5,
    comment:
      "The team arrived on time and left the apartment looking spotless. Booking and communication were both easy.",
    submittedAt: "2026-09-18",
    isVisible: true,
  },
  {
    id: "review-6002",
    customerId: "customer-3002",
    providerId: "provider-1004",
    bookingId: "booking-4002",
    rating: 4,
    comment:
      "The tap replacement was completed neatly. A short update about the arrival time would have made the visit even smoother.",
    submittedAt: "2026-09-24",
    isVisible: true,
  },
  {
    id: "review-6003",
    customerId: "customer-3003",
    providerId: "provider-1005",
    bookingId: "booking-4003",
    rating: 5,
    comment:
      "Excellent installation and careful cleanup afterward. I would book this service again.",
    submittedAt: "2026-10-04",
    isVisible: true,
  },
  {
    id: "review-6004",
    customerId: "customer-3004",
    providerId: "provider-1002",
    bookingId: "booking-4004",
    rating: 3,
    comment:
      "The repair was completed, though the appointment started later than expected. The provider explained the delay.",
    submittedAt: "2026-10-09",
    isVisible: true,
  },
  {
    id: "review-6005",
    customerId: "customer-3005",
    providerId: "provider-1003",
    bookingId: "booking-4005",
    rating: 4,
    comment:
      "The bedroom looks much brighter and the finish is smooth. There was a small scheduling change during the week.",
    submittedAt: "2026-10-14",
    isVisible: false,
  },
  {
    id: "review-6006",
    customerId: "customer-3006",
    providerId: "provider-1006",
    bookingId: "booking-4006",
    rating: 5,
    comment:
      "The garden was tidied carefully and all cuttings were cleared away. Friendly and professional service.",
    submittedAt: "2026-10-22",
    isVisible: true,
  },
  {
    id: "review-6007",
    customerId: "customer-3007",
    providerId: "provider-1007",
    bookingId: "booking-4007",
    rating: 4,
    comment:
      "The windows came out clear and the team worked efficiently. Good value for the service.",
    submittedAt: "2026-10-30",
    isVisible: true,
  },
  {
    id: "review-6008",
    customerId: "customer-3008",
    providerId: "provider-1008",
    bookingId: "booking-4008",
    rating: 2,
    comment:
      "The shelving is sturdy, but the visit took longer than estimated and the final area needed extra cleanup.",
    submittedAt: "2026-11-06",
    isVisible: true,
  },
];

export const demoComplaints: DemoComplaint[] = [
  {
    id: "complaint-7001",
    customerId: "customer-3004",
    providerId: "provider-1002",
    bookingId: "booking-4004",
    reason:
      "The final repair appointment started significantly later than the agreed arrival window.",
    submittedAt: "2026-10-08",
    status: "pending",
    adminNotes: "",
  },
  {
    id: "complaint-7002",
    customerId: "customer-3005",
    providerId: "provider-1003",
    bookingId: "booking-4005",
    reason:
      "A paint mark was left on a nearby fixture after the bedroom repaint.",
    submittedAt: "2026-10-14",
    status: "resolved",
    adminNotes:
      "Demo note: provider confirmed the fixture was cleaned during a follow-up visit.",
  },
  {
    id: "complaint-7003",
    customerId: "customer-3006",
    providerId: "provider-1006",
    bookingId: "booking-4006",
    reason:
      "The garden service took longer than expected and the original completion estimate was not updated.",
    submittedAt: "2026-10-21",
    status: "under_review",
    adminNotes: "Demo note: awaiting a response from the provider.",
  },
  {
    id: "complaint-7004",
    customerId: "customer-3007",
    providerId: "provider-1007",
    bookingId: "booking-4007",
    reason:
      "One upper-floor window was missed during the scheduled cleaning visit.",
    submittedAt: "2026-10-29",
    status: "pending",
    adminNotes: "",
  },
  {
    id: "complaint-7005",
    customerId: "customer-3008",
    providerId: "provider-1008",
    bookingId: "booking-4008",
    reason:
      "The shelving installation was completed, but packaging and dust were left in the work area.",
    submittedAt: "2026-11-05",
    status: "resolved",
    adminNotes:
      "Demo note: customer confirmed the work area was cleaned during the provider's return visit.",
  },
];
