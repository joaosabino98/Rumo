export interface TripRow {
  id: string;
  slug: string;
  titlePt: string;
  titleEn: string;
  destinationName: string;
  centerLat: number;
  centerLng: number;
  countryCode: string;
  timezone: string;
  travelerCount: number;
  startDate: string;
  endDate: string;
  datesFlexible?: boolean;
  defaultLocale: string;
  isPublic: boolean;
  isFeatured?: boolean;
  status?: string;
  closingNote?: string;
  coverImageUrl?: string;
  organizerName: string;
  inviteCode?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface StayRow {
  id: string;
  tripId: string;
  name: string;
  address: string;
  lat: number;
  lng: number;
  externalUrl: string;
  checkInNotePt: string;
  checkInNoteEn: string;
  luggageStrategyNotePt: string;
  luggageStrategyNoteEn: string;
  startDate: string;
  endDate: string;
}

export interface TransportLegRow {
  id: string;
  tripId: string;
  direction: string;
  mode: string;
  code: string;
  departureTime: string;
  arrivalTime: string;
  terminalOrStation: string;
  transferSummaryPt: string;
  transferSummaryEn: string;
}

export interface DayRow {
  id: string;
  tripId: string;
  dayIndex: number;
  date: string;
  titlePt: string;
  titleEn: string;
  themeColorHex: string;
  summaryPt: string;
  summaryEn: string;
  coverImageUrl?: string;
}

export interface ClusterRow {
  id: string;
  tripId: string;
  dayId: string | null;
  namePt: string;
  nameEn: string;
  colorHex: string;
  transitHintPt: string;
  transitHintEn: string;
  centroidLat: number;
  centroidLng: number;
}

export interface ItineraryOptionRow {
  id: string;
  tripId: string;
  key: string;
  labelPt: string;
  labelEn: string;
  taglinePt: string;
  taglineEn: string;
  recommendedPassName: string;
  passAdjustedTotalEur: number | null;
  passSavingsNotePt: string;
  passSavingsNoteEn: string;
  sortOrder: number;
}

export interface StopRow {
  id: string;
  tripId: string;
  dayId: string | null;
  clusterId: string | null;
  sortOrder: number;
  name: string;
  category: string;
  address: string;
  lat: number;
  lng: number;
  plannedStart: string;
  plannedEnd: string;
  durationMinutes: number;
  isLocked: boolean;
  isIndoor: boolean;
  bookingStatus: string;
  optionKey: string | null;
  estimatedCostEur: number;
  priceInfoPt: string;
  priceInfoEn: string;
  openingHoursNotePt: string;
  openingHoursNoteEn: string;
  notesPt: string;
  notesEn: string;
  transitHintPt?: string;
  transitHintEn?: string;
  externalUrl: string;
  imageUrl?: string;
  imageAttribution?: string;
  isAnonymized?: boolean;
  source: string;
}

export interface PassRecommendationRow {
  id: string;
  tripId: string;
  name: string;
  priceEur: number;
  verdict: string;
  targetOptionKey: string | null;
  coverageSummaryPt: string;
  coverageSummaryEn: string;
  mathBreakdownPt: string;
  mathBreakdownEn: string;
}

export interface TripAlertRow {
  id: string;
  tripId: string;
  dayId: string | null;
  severity: string;
  category: string;
  titlePt: string;
  titleEn: string;
  bodyPt: string;
  bodyEn: string;
}

export interface SuggestionVoteRow {
  id: string;
  suggestionId: string;
  voterToken: string;
  voterName: string;
  voterInitials: string;
  createdAt: string;
}

export interface GroupSuggestionWithVotes {
  id: string;
  tripId: string;
  placeName: string;
  address: string;
  lat: number | null;
  lng: number | null;
  authorName: string;
  authorInitials: string;
  note: string;
  imageUrl?: string;
  imageAttribution?: string;
  status: string;
  suggestedDayId: string | null;
  createdAt: string;
  votes: SuggestionVoteRow[];
}

export interface HourlyWeatherPoint {
  time: string;
  temp: number;
  precipProb: number;
  weatherCode: number;
  windSpeed: number;
}

export interface WeatherDayRow {
  id: string;
  tripId: string;
  date: string;
  hourly: HourlyWeatherPoint[];
  sunrise: string;
  sunset: string;
  tempMin: number;
  tempMax: number;
  precipProbMax: number;
  weatherCode: number;
  fetchedAt: string;
}

export interface FullTripPayload {
  trip: TripRow;
  stays: StayRow[];
  transportLegs: TransportLegRow[];
  days: DayRow[];
  clusters: ClusterRow[];
  itineraryOptions: ItineraryOptionRow[];
  stops: StopRow[];
  passes: PassRecommendationRow[];
  alerts: TripAlertRow[];
  suggestions: GroupSuggestionWithVotes[];
  weather: WeatherDayRow[];
  isOrganizer: boolean;
  hasPrivateAccess?: boolean;
  syncedAt: string;
}
