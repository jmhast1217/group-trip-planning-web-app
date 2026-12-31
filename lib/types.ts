// The shapes of data shared by the server and the screens.

export type DateRange = { start: string; end: string }; // "2027-06-01"

export type Answers = {
  name: string;
  budget: number;
  city: string;
  interests: string;
  dates: DateRange[];
};

export type Idea = {
  destination: string;
  tagline: string;
  why: string;
  highlights: string[];
  startDate: string;
  endDate: string;
  lodging: number;
  food: number;
  activities: number;
  travel: Record<string, number>; // person id -> travel cost
  sample: boolean;
};

export type OptionView = Omit<Idea, "travel"> & {
  id: string;
  costs: { personId: string; name: string; total: number }[];
  datesWorkFor: number;
  fitsAllBudgets: boolean;
  overMyBudget: boolean;
  iAmFree: boolean;
  votes: number | null; // hidden until voting closes
};

export type TripStatus = "collecting" | "generating" | "voting" | "closed";

export type TripView = {
  id: string;
  name: string;
  currency: string;
  status: TripStatus;
  isOrganizer: boolean;
  people: { id: string; name: string; voted: boolean }[];
  me: (Answers & { id: string; vote: string | null }) | null;
  options: OptionView[];
  winnerId: string | null;
  tiedIds: string[];
  aiLeft: number;
};

export const CURRENCIES = ["USD", "EUR", "GBP", "CAD", "AUD"];
export const MAX_PEOPLE = 12;
