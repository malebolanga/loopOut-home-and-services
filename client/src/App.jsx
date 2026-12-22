// src/App.jsx
import { BrowserRouter, Routes, Route, Navigate, useLocation, useNavigate, useParams } from "react-router-dom";
import { HelmetProvider } from "react-helmet-async";
import Header from "./components/Header";
import Footer from "./components/Footer";
import PrivateRoute from "./components/PrivateRoute";
import AuthSessionManager from "./components/AuthSessionManager";
import NeuralSplash from "./components/NeuralSplash";
import { useEffect, useRef, lazy, Suspense } from "react";
import ScrollToTop from "./components/ScrollToTop";
import { useSelector, useDispatch } from "react-redux";
import { signOutUserSuccess } from "./redux/user/userSlice";
import { authenticatedFetch, clearPersistedSessionToken, persistSessionToken } from "./utils/authenticatedFetch";
import { setWishlistCount } from "./redux/frontendSlice";
import { getWishlistBackend } from "./services/wishlist.service";
import { AnimatePresence } from 'framer-motion';
import PageTransition from './components/PageTransition';
import NeuralLoader from "./components/NeuralLoader";
import CompareWidget from "./components/CompareWidget";
import AIAssistantWidget from "./components/AIAssistantWidget";
import BottomNav from "./components/BottomNav";
import PhoneNotificationManager from "./components/PhoneNotificationManager";
import EmergencySOS from "./components/EmergencySOS";
import GlobalToastHost from "./components/GlobalToastHost";
import RouteErrorBoundary from "./components/RouteErrorBoundary";

// Core page: keep Home immediate; load authentication only when it is opened.
import Home from "./pages/Home";
const SignIn = lazy(() => import("./pages/SignIn"));
const SignUp = lazy(() => import("./pages/SignUp"));
const ForgotPassword = lazy(() => import("./pages/ForgotPassword"));

// Dynamic / Code-Splitted Pages (Lazy-loaded on-demand)
const Profile = lazy(() => import("./pages/Profile"));
const Search = lazy(() => import("./pages/Search"));
const Message = lazy(() => import("./pages/Message"));

const SearchRoute = () => {
  const location = useLocation();
  const category = new URLSearchParams(location.search).get('category')?.toLowerCase();

  if (category === 'delivery') {
    return <Navigate to="/shuttles?vehicleType=moving" replace />;
  }

  return <PageTransition><Search /></PageTransition>;
};

// Dashboard Page
const DashBoard = lazy(() => import("./pages/DashBoard"));
const ProDashboard = lazy(() => import("./pages/ProDashboard"));

const HostDashboard = lazy(() => import("./pages/HostDashboard"));
const HostEarnings = lazy(() => import("./pages/HostEarnings"));
const HostTools = lazy(() => import("./pages/HostTools"));

// Listing Related Pages
const CreateListing = lazy(() => import("./pages/CreateListing"));
const ListingCreationGate = lazy(() => import("./components/ListingCreationGate"));
const UpdateListing = lazy(() => import("./pages/UpdateListing"));
const Listing = lazy(() => import("./pages/Listing"));
const RentPage = lazy(() => import("./pages/RentPage"));
const List = lazy(() => import("./pages/List"));
const MyListing = lazy(() => import("./pages/MyListing"));
const ListingsPage = lazy(() => import("./pages/ListingsPage"));
const ForSale = lazy(() => import("./pages/ForSale"));
const Sell = lazy(() => import("./pages/Sell"));
const Output = lazy(() => import("./pages/Output"));
const ListingSuccess = lazy(() => import("./pages/ListingSuccess"));
const SellListing = lazy(() => import("./pages/SellListing"));
const ForRent = lazy(() => import("./pages/ForRent"));
const OverNight = lazy(() => import("./pages/OverNight"));
const Commercial = lazy(() => import("./pages/Commercial"));
const HelperList = lazy(() => import("./pages/HelperList"));
const HelpersHomePage = lazy(() => import('./pages/HelpersHomePage'));
const EventsHomePage = lazy(() => import('./pages/EventsHomePage'));
const ListingsHomePage = lazy(() => import('./pages/ListingsHomePage'));
const ServicesHomePage = lazy(() => import('./pages/ServicesHomePage'));

// Service Pages
const Services = lazy(() => import('./pages/Services'));
const HelperPage = lazy(() => import('./pages/HelperPage'));
const EventPage = lazy(() => import('./pages/EventPage'));
const PrivateTutor = lazy(() => import('./pages/PrivateTutor'));
const UpdateHelper = lazy(() => import('./pages/UpdateHelper'));
const UpdateService = lazy(() => import('./pages/UpdateService'));

// Car Wash Page
const CarWashPage = lazy(() => import('./pages/CarWashPage'));

// Shuttle & Transport Page
const ShuttlePage = lazy(() => import('./pages/ShuttlePage'));
const ShuttleTicketPage = lazy(() => import('./pages/ShuttleTicketPage'));
const DriverVehiclesPage = lazy(() => import('./pages/DriverVehiclesPage'));

// Storage Page
const StoragePage = lazy(() => import('./pages/StoragePage'));

// AI & Content Pages
const FreshaCalendarPage = lazy(() => import('./pages/FreshaCalendarPage'));
const Ai = lazy(() => import("./pages/Ai"));
const Content = lazy(() => import("./pages/Content"));
const ArticlePages = lazy(() => import('./pages/ArticlePages'));
const AIHelpCenter = lazy(() => import('./pages/AIHelpCenter'));
const HelpCenter = lazy(() => import('./pages/HelpCenter'));
import Planner from './pages/Planner';
const ForBusiness = lazy(() => import('./pages/ForBusiness'));

// Informational Pages
const About = lazy(() => import("./pages/About"));
const Contact = lazy(() => import("./pages/Contact"));
const Become = lazy(() => import("./pages/Become"));
const HostingMenu = lazy(() => import("./pages/HostingMenu"));
const Adiver = lazy(() => import("./pages/Adiver"));
const LifestyleDecor = lazy(() => import("./pages/LifestyleDecor"));
const Users = lazy(() => import('./pages/Users'));
const UserListings = lazy(() => import('./pages/UserListings'));
const Pricing = lazy(() => import('./pages/Pricing'));
const Verification = lazy(() => import('./pages/Verification'));
const AdminVerificationReview = lazy(() => import('./pages/AdminVerificationReview'));

// Payment & Promotion
const PromotionSelection = lazy(() => import('./pages/PromotionSelection'));
const PaymentMethod = lazy(() => import('./pages/PaymentMethod'));
const Sale = lazy(() => import("./pages/Sale"));
const RecentlyViewedPage = lazy(() => import("./pages/RecentlyViewedPage"));

// Help & Resources
const PropertySafety = lazy(() => import("./components/PropertySafety"));
const SafetyHelper = lazy(() => import("./components/SafetyHelper"));
const SafetyServices = lazy(() => import("./components/SafetyServices"));
const Newsroom = lazy(() => import("./components/Newsroom"));
const HowItWorks = lazy(() => import('./components/HowItWorks'));
const Investors = lazy(() => import('./components/Investors'));
const DiversityPage = lazy(() => import('./components/DiversityPage'));
const HostingResources = lazy(() => import('./components/HostingResources'));
const HostYourHome = lazy(() => import('./components/HostYourHome'));
const HostExperience = lazy(() => import('./components/HostExperience'));
const ResponsibleHosting = lazy(() => import('./components/ResponsibleHosting'));
const CommunityCenter = lazy(() => import('./components/CommunityCenter'));
const TrustAndSafety = lazy(() => import('./components/TrustAndSafety'));
const SiteMap = lazy(() => import('./components/SiteMap'));
const CookiePolicy = lazy(() => import('./components/CookiePolicy'));
const PrivacyPolicy = lazy(() => import('./components/PrivacyPolicy'));
const AboutLoop = lazy(() => import('./components/AboutLoop'));
const TermsOfService = lazy(() => import('./components/TermsOfService'));
const LoginRequiredPage = lazy(() => import('./components/LoginRequiredPage'));

// User Features
const Wishlist = lazy(() => import('./pages/WishList'));
const Events = lazy(() => import('./pages/Events'));
const Private = lazy(() => import("./pages/Private"));
const Notifications = lazy(() => import('./pages/Notifications'));

// User Profile
const UserProfile = lazy(() => import('./pages/UserProfile'));
const SettingsPage = lazy(() => import('./pages/settings'));
const Rewards = lazy(() => import('./pages/Rewards'));
const Matchmaker = lazy(() => import('./pages/Matchmaker'));
const Radar = lazy(() => import('./pages/Radar'));
const QuickBook = lazy(() => import('./pages/QuickBook'));
const FoodMarketplacePage = lazy(() => import('./pages/FoodMarketplacePage'));
const MyFoodOrders = lazy(() => import('./pages/MyFoodOrders'));
const MyLoopOut = lazy(() => import('./pages/MyLoopOut'));
const Splitter = lazy(() => import('./pages/Splitter'));

// Photography Helper Page
const PhotographyHelperPage = lazy(() => import('./pages/PhotographyHelperPage'));
const BeautyPage = lazy(() => import('./pages/BeautyPage'));
const BarberPage = lazy(() => import('./pages/BarberPage'));
const TattooPage = lazy(() => import('./pages/TattooPage'));
const ChefPage = lazy(() => import('./pages/ChefPage'));

// Trip Components
const TripSearch = lazy(() => import('./pages/TripSearch'));
const TripDetail = lazy(() => import('./pages/TripDetail'));
const Trips = lazy(() => import('./pages/Trips'));
const Trip = lazy(() => import('./pages/Trip'));

const SmartSearchPage = lazy(() => import('./pages/SmartSearchPage'));
const ExplorePage = lazy(() => import("./pages/ExplorePage"));
const Inbox = lazy(() => import('./pages/Inbox'));

const CreateRequest = lazy(() => import('./pages/CreateRequest'));
const WorkNow = lazy(() => import('./pages/WorkNow'));
const TyreProviderRegistration = lazy(() => import('./pages/TyreProviderRegistration'));
const MechanicProviderRegistration = lazy(() => import('./pages/MechanicProviderRegistration'));
const TaxiDispatch = lazy(() => import('./pages/TaxiDispatch'));
const TaxiRideShare = lazy(() => import('./pages/TaxiRideShare'));
const MicroGigs = lazy(() => import('./pages/MicroGigs'));

// Categories page
const Categories = lazy(() => import('./pages/Categories'));
const UpcomingBookings = lazy(() => import('./pages/UpcomingBookings'));

import 'leaflet/dist/leaflet.css';

const AnimatedRoutes = () => {
  const location = useLocation();
  return (
    <AnimatePresence mode="wait">
      <Routes location={location} key={location.pathname}>
        {/* Core Routes - Specific paths first */}
        <Route path="/" element={<PageTransition><Home /></PageTransition>} />
        <Route path="/sign-in" element={<PageTransition><SignIn /></PageTransition>} />
        <Route path="/sign-up" element={<PageTransition><SignUp /></PageTransition>} />
        <Route path="/forgot-password" element={<PageTransition><ForgotPassword /></PageTransition>} />
        <Route path="/search" element={<SearchRoute />} />
        <Route path="/messages" element={<PageTransition><Inbox /></PageTransition>} />
        <Route path="/inbox" element={<PageTransition><Inbox /></PageTransition>} />
        <Route path="/smart-search" element={<PageTransition><SmartSearchPage /></PageTransition>} />

        <Route path="/dashboard" element={<PageTransition><DashBoard /></PageTransition>} />
        <Route path="/pro" element={<PageTransition><ProDashboard /></PageTransition>} />
        <Route path="/host-dashboard" element={<PageTransition><HostDashboard /></PageTransition>} />
        <Route path="/host-earnings" element={<PageTransition><HostEarnings /></PageTransition>} />
        <Route path="/host-tools" element={<PageTransition><HostTools /></PageTransition>} />
        <Route path="/explore" element={<PageTransition><ExplorePage /></PageTransition>} />
        <Route path="/categories" element={<PageTransition><Categories /></PageTransition>} />
        <Route path="/for-business" element={<PageTransition><ForBusiness /></PageTransition>} />

        {/* User Profile - Specific before dynamic */}
        <Route path="/user/:id" element={<PageTransition><UserProfile /></PageTransition>} />
        <Route path="/user-profile/:id" element={<PageTransition><UserProfile /></PageTransition>} />

        {/* Specific Listing Routes */}
        <Route path="/list" element={<PageTransition><List /></PageTransition>} />
        <Route path="/listings/:type" element={<PageTransition><ListingsPage /></PageTransition>} />
        <Route path="/for-rent" element={<PageTransition><ForRent /></PageTransition>} />
        <Route path="/for-sale" element={<PageTransition><ForSale /></PageTransition>} />
        <Route path="/sell" element={<PageTransition><Sell /></PageTransition>} />
        <Route path="/output" element={<PageTransition><Output /></PageTransition>} />
        <Route path="/listing-success" element={<PageTransition><ListingSuccess /></PageTransition>} />
        <Route path="/sell-item/:id" element={<PageTransition><SellListing /></PageTransition>} />
        <Route path="/helper-list" element={<PageTransition><HelperList /></PageTransition>} />
        <Route path="/commercial" element={<PageTransition><Commercial /></PageTransition>} />
        <Route path="/overnight" element={<PageTransition><OverNight /></PageTransition>} />
        <Route path="/listing/:listingId" element={<PageTransition><Listing /></PageTransition>} />
        <Route path="/property/:listingId" element={<PageTransition><Listing /></PageTransition>} />
        <Route path="/rent/:listingId" element={<PageTransition><Listing /></PageTransition>} />
        <Route path="/helper-home-page" element={<PageTransition><HelpersHomePage /></PageTransition>} />
        <Route path="/event-home-page" element={<PageTransition><EventsHomePage /></PageTransition>} />
        <Route path="/listing" element={<PageTransition><ListingsHomePage /></PageTransition>} />
        <Route path="/listing-home-page" element={<PageTransition><ListingsHomePage /></PageTransition>} />
        <Route path="/service-home-page" element={<PageTransition><ServicesHomePage /></PageTransition>} />
        <Route path="/looking-for" element={<Navigate to="/micro-gigs" replace />} />
        <Route path="/micro-gigs" element={<PageTransition><MicroGigs /></PageTransition>} />
        <Route path="/gigs" element={<PageTransition><MicroGigs /></PageTransition>} />
        <Route path="/neighborhood-gigs" element={<PageTransition><MicroGigs /></PageTransition>} />
        <Route path="/create-request" element={<PageTransition><CreateRequest /></PageTransition>} />
        <Route path="/work-now" element={<PageTransition><WorkNow /></PageTransition>} />
        <Route path="/tyre-assist" element={<Navigate to="/work-now?service=tyre" replace />} />
        <Route path="/tyre-assist/register" element={<PageTransition><TyreProviderRegistration /></PageTransition>} />
        <Route path="/mechanic-assist/register" element={<PageTransition><MechanicProviderRegistration /></PageTransition>} />
        <Route path="/taxi" element={<PageTransition><TaxiDispatch /></PageTransition>} />
        <Route path="/taxi/share/:shareToken" element={<PageTransition><TaxiRideShare /></PageTransition>} />

        {/* Shuttle & Transport Routes */}
        <Route path="/shuttles" element={<PageTransition><ShuttlePage /></PageTransition>} />
        <Route path="/shuttles/vehicles" element={<PageTransition><DriverVehiclesPage /></PageTransition>} />
        <Route path="/shuttle" element={<Navigate to="/shuttles" replace />} />
        <Route path="/transport" element={<Navigate to="/shuttles" replace />} />

        {/* Trip Routes */}
        <Route path="/trips" element={<PageTransition><Trips /></PageTransition>} />
        <Route path="/trip" element={<PageTransition><Trip /></PageTransition>} />
        <Route path="/trip/:id" element={<PageTransition><TripDetail /></PageTransition>} />
        <Route path="/plan-trip" element={<PageTransition><TripSearch /></PageTransition>} />

        {/* Service Routes */}
        <Route path="/carwash/:id" element={<PageTransition><CarWashPage /></PageTransition>} />
        <Route path="/storage/:id" element={<PageTransition><StoragePage /></PageTransition>} />
        <Route path="/photography" element={<Navigate to="/search?type=helpers&subType=photography&searchTerm=photography" replace />} />
        <Route path="/photography/:id" element={<PageTransition><PhotographyHelperPage /></PageTransition>} />
        <Route path="/beauty/:id"      element={<PageTransition><BeautyPage /></PageTransition>} />
        <Route path="/barber" element={<Navigate to="/search?type=helpers&subType=barber&searchTerm=barber" replace />} />
        <Route path="/barber/:id"      element={<PageTransition><HelperPage /></PageTransition>} />
        <Route path="/tattoo/:id"      element={<PageTransition><TattooPage /></PageTransition>} />
        <Route path="/chef" element={<Navigate to="/search?type=helpers&subType=chef&searchTerm=chef" replace />} />
        <Route path="/chef/:id" element={<PageTransition><ChefPage /></PageTransition>} />
        <Route path="/helper/:id" element={<PageTransition><HelperPage /></PageTransition>} />
        <Route path="/event/:id" element={<PageTransition><EventPage /></PageTransition>} />
        <Route path="/privatetutor/:id" element={<PageTransition><PrivateTutor /></PageTransition>} />
        <Route path="/service/:serviceId" element={<PageTransition><Services /></PageTransition>} />
        <Route path="/update-helper/:helperId" element={<PageTransition><UpdateHelper /></PageTransition>} />
        <Route path="/update-service/:serviceId" element={<PageTransition><UpdateService /></PageTransition>} />

        {/* User Routes */}
        <Route path="/calendar" element={<PageTransition><FreshaCalendarPage /></PageTransition>} />
        <Route path="/schedule" element={<PageTransition><FreshaCalendarPage /></PageTransition>} />
        <Route path="/upcoming-bookings" element={<PageTransition><UpcomingBookings /></PageTransition>} />
        <Route path="/my-bookings" element={<PageTransition><UpcomingBookings /></PageTransition>} />
        <Route path="/upcoming" element={<PageTransition><UpcomingBookings /></PageTransition>} />
        <Route path="/my-loopout" element={<PageTransition><MyLoopOut /></PageTransition>} />
        <Route path="/users" element={<PageTransition><Users /></PageTransition>} />
        <Route path="/events/:id" element={<PageTransition><Events /></PageTransition>} />
        <Route path="/notifications" element={<PageTransition><Notifications /></PageTransition>} />
        <Route path="/messages/:id" element={<PageTransition><Inbox /></PageTransition>} />
        <Route path="/inbox/:id" element={<PageTransition><Inbox /></PageTransition>} />
        <Route path="/settings" element={<PageTransition><SettingsPage /></PageTransition>} />

        {/* Dynamic User Routes */}
        <Route path="/:userId/list" element={<PageTransition><MyListing /></PageTransition>} />
        <Route path="/:userId/listings" element={<PageTransition><UserListings /></PageTransition>} />
        <Route path="/listings/user/:id" element={<PageTransition><UserListings /></PageTransition>} />

        {/* Content & AI Routes */}
        <Route path="/ai" element={<PageTransition><Ai /></PageTransition>} />
        <Route path="/content" element={<PageTransition><Content /></PageTransition>} />
        <Route path="/first-time-buyers" element={<PageTransition><ArticlePages /></PageTransition>} />
        <Route path="/ai-help-center" element={<PageTransition><AIHelpCenter /></PageTransition>} />
        <Route path="/loopbot" element={<PageTransition><AIHelpCenter /></PageTransition>} />
        <Route path="/help-center" element={<PageTransition><HelpCenter /></PageTransition>} />
        <Route path="/planner" element={<PageTransition><Planner /></PageTransition>} />

        {/* Informational Routes */}
        <Route path="/propertysafety" element={<PageTransition><PropertySafety /></PageTransition>} />
        <Route path="/safetyservices" element={<PageTransition><SafetyServices /></PageTransition>} />
        <Route path="/safetyhelper" element={<PageTransition><SafetyHelper /></PageTransition>} />
        <Route path="/about" element={<PageTransition><About /></PageTransition>} />
        <Route path="/contact" element={<PageTransition><Contact /></PageTransition>} />
        <Route path="/pricing" element={<PageTransition><Pricing /></PageTransition>} />
        <Route path="/become" element={<PageTransition><Become /></PageTransition>} />
        <Route path="/hosting-menu" element={<PageTransition><HostingMenu /></PageTransition>} />
        <Route path="/adiver" element={<PageTransition><Adiver /></PageTransition>} />
        <Route path="/lifestyle-decor" element={<PageTransition><LifestyleDecor /></PageTransition>} />

        {/* Payment & Promotion */}
        <Route path="/promote" element={<PageTransition><PromotionSelection /></PageTransition>} />
        <Route path="/payment" element={<PageTransition><PaymentMethod /></PageTransition>} />

        {/* Help & Resources */}
        <Route path="/sitemap" element={<PageTransition><SiteMap /></PageTransition>} />
        <Route path="/login-required" element={<PageTransition><LoginRequiredPage /></PageTransition>} />
        <Route path="/terms" element={<PageTransition><TermsOfService /></PageTransition>} />
        <Route path="/privacy" element={<PageTransition><PrivacyPolicy /></PageTransition>} />
        <Route path="/aboutloop" element={<PageTransition><AboutLoop /></PageTransition>} />
        <Route path="/cookies" element={<PageTransition><CookiePolicy /></PageTransition>} />
        <Route path="/investors" element={<PageTransition><Investors /></PageTransition>} />
        <Route path="/trust" element={<PageTransition><TrustAndSafety /></PageTransition>} />
        <Route path="/community" element={<PageTransition><CommunityCenter /></PageTransition>} />
        <Route path="/responsible" element={<PageTransition><ResponsibleHosting /></PageTransition>} />
        <Route path="/host-experience" element={<PageTransition><HostExperience /></PageTransition>} />
        <Route path="/host" element={<PageTransition><HostYourHome /></PageTransition>} />
        <Route path="/host/helper" element={<HostCreateRedirect tab="online" />} />
        <Route path="/host/services" element={<HostCreateRedirect tab="experiences" />} />
        <Route path="/host/home" element={<HostCreateRedirect tab="property" />} />
        <Route path="/hosting-resources" element={<PageTransition><HostingResources /></PageTransition>} />
        <Route path="/diversity-belonging" element={<PageTransition><DiversityPage /></PageTransition>} />
        <Route path="/how-it-works" element={<PageTransition><HowItWorks /></PageTransition>} />
        <Route path="/newsroom" element={<PageTransition><Newsroom /></PageTransition>} />
        <Route path="/recently-viewed" element={<PageTransition><RecentlyViewedPage /></PageTransition>} />
        <Route path="/food" element={<PageTransition><FoodMarketplacePage /></PageTransition>} />
        <Route path="/food/register" element={<PageTransition><FoodMarketplacePage /></PageTransition>} />
        <Route path="/lunch" element={<PageTransition><FoodMarketplacePage /></PageTransition>} />
        <Route path="/lunch/register" element={<PageTransition><FoodMarketplacePage /></PageTransition>} />
        <Route path="/my-orders" element={<PageTransition><MyFoodOrders /></PageTransition>} />
        <Route path="/my-food-orders" element={<PageTransition><MyFoodOrders /></PageTransition>} />
        <Route path="/food/orders" element={<PageTransition><MyFoodOrders /></PageTransition>} />

        {/* Private Routes */}
        <Route element={<PrivateRoute />}>
          <Route path="/shuttle-ticket/:bookingId" element={<PageTransition><ShuttleTicketPage /></PageTransition>} />
          <Route path="/sale" element={<PageTransition><Sale /></PageTransition>} />
          <Route path="/profile" element={<PageTransition><Profile /></PageTransition>} />
          <Route path="/wishlist" element={<PageTransition><Wishlist /></PageTransition>} />
          <Route path="/rewards" element={<PageTransition><Rewards /></PageTransition>} />
          <Route path="/matchmaker" element={<PageTransition><Matchmaker /></PageTransition>} />
          <Route path="/radar" element={<PageTransition><Radar /></PageTransition>} />
          <Route path="/quick-book" element={<PageTransition><QuickBook /></PageTransition>} />
          <Route path="/verification" element={<PageTransition><Verification /></PageTransition>} />
          <Route path="/admin/verification" element={<PageTransition><AdminVerificationReview /></PageTransition>} />
          <Route path="/create-listing" element={<CreateListingRedirect />} />
          <Route path="/:userId/create-listing" element={<PageTransition><ListingCreationGate><CreateListing /></ListingCreationGate></PageTransition>} />
          <Route path="/update-listing/:listingId" element={<PageTransition><UpdateListing /></PageTransition>} />
          <Route path="/splitter" element={<PageTransition><Splitter /></PageTransition>} />
        </Route>

        <Route path="/private" element={<PageTransition><Private /></PageTransition>} />

        {/* Short-form Listing Redirect (domain/ID) */}
        <Route path="/:id" element={<ListingRedirect />} />
      </Routes>
    </AnimatePresence>
  );
};

// Helper component to handle direct ID redirects
const ListingRedirect = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { pathname } = useLocation();

  useEffect(() => {
    // If it's a 24-character hex string (standard MongoDB ID format)
    if (/^[0-9a-fA-F]{24}$/.test(id)) {
      navigate(`/listing/${id}`, { replace: true });
    } else {
      // If not an ID, redirect to home or 404
      navigate('/', { replace: true });
    }
  }, [id, navigate]);

  return null;
};

// Friendly host URLs used by the desktop footer. Signed-in hosts go directly
// to the matching step of the existing Create Listing flow.
const HostCreateRedirect = ({ tab }) => {
  const { currentUser } = useSelector((state) => state.user);
  const userId = currentUser?._id || currentUser?.id;
  if (!userId) return <Navigate to="/login-required" replace />;
  if (currentUser?.offeringType === 'viewer') return <Navigate to="/become" replace />;
  return <Navigate to={`/${userId}/create-listing?tab=${tab}`} replace />;
};

const CreateListingRedirect = () => {
  const { currentUser } = useSelector((state) => state.user);
  const location = useLocation();
  const userId = currentUser?._id || currentUser?.id;

  if (!userId) {
    return <Navigate to={`/sign-in?redirect=${encodeURIComponent(location.pathname + location.search)}`} replace />;
  }
  if (currentUser?.offeringType === 'viewer') {
    return <Navigate to="/become" replace />;
  }
  if (currentUser?.offeringType === 'food') {
    return <Navigate to="/food/register" replace />;
  }
  return <Navigate to={`/${userId}/create-listing${location.search}`} replace />;
};

import OnboardingGuide from './components/OnboardingGuide';


function AppContent() {
  const location = useLocation();
  const { currentUser } = useSelector((state) => state.user);

  // Safety net: some pages lock body scroll for galleries/overlays via a
  // plain function call (not tied to a cleanup effect). If the user
  // navigates away without explicitly closing that overlay, the lock never
  // gets released and the whole app becomes stuck unscrollable. Resetting
  // it on every route change guarantees it can never persist across pages.
  useEffect(() => {
    document.body.style.overflow = '';
  }, [location.pathname]);

  useEffect(() => {
    if (!currentUser?._id || currentUser.shareActivityWithAdmins !== true) return;
    const path = location.pathname.toLowerCase();
    const section = path === '/' ? 'Home'
      : /search/.test(path) ? 'Search'
      : /helper|barber|beauty|photography|tattoo|chef|carwash|privatetutor|animals|washingmat/.test(path) ? 'Helpers'
      : /service|provider/.test(path) ? 'Services'
      : /property|listing|rent|overnight|for-rent/.test(path) ? 'Property'
      : /food|lunch/.test(path) ? 'Food'
      : /shop/.test(path) ? 'Shops'
      : /event/.test(path) ? 'Events'
      : /booking|calendar|trip/.test(path) ? 'Bookings'
      : /message|conversation/.test(path) ? 'Messages'
      : /profile|settings/.test(path) ? 'Profile'
      : /sell|sale|for-sale/.test(path) ? 'Sell'
      : 'Other';
    const sessionId = globalThis.crypto?.randomUUID?.() || (Date.now() + '-' + Math.random().toString(36).slice(2));
    const recordActivity = (durationSeconds) => authenticatedFetch('/api/stats/section-activity', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ section, sessionId, durationSeconds }),
    }).catch(() => {});
    recordActivity(0);
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') recordActivity(30);
    }, 30000);
    return () => window.clearInterval(intervalId);
  }, [currentUser?._id, currentUser?.shareActivityWithAdmins, location.pathname]);

  useEffect(() => {
    if (!currentUser?._id || currentUser.shareDetailedActivityWithAdmins !== true) return;
    const path = location.pathname.toLowerCase();
    const pageKey = path === '/' ? 'home'
      : /search/.test(path) ? 'search'
      : /helper|barber|beauty|photography|tattoo|chef|carwash|privatetutor|animals|washingmat/.test(path) ? 'helper'
      : /service|provider/.test(path) ? 'service'
      : /property|listing|rent|overnight|for-rent/.test(path) ? 'property'
      : /food|lunch/.test(path) ? 'food'
      : /shop/.test(path) ? 'shop'
      : /event/.test(path) ? 'event'
      : /booking|calendar|trip/.test(path) ? 'booking'
      : /message|conversation/.test(path) ? 'messages'
      : /profile|settings/.test(path) ? 'profile'
      : /sell|sale|for-sale/.test(path) ? 'sell'
      : 'other';
    const section = ({ home: 'Home', search: 'Search', property: 'Property', service: 'Services', helper: 'Helpers', food: 'Food', shop: 'Shops', event: 'Events', booking: 'Bookings', messages: 'Messages', profile: 'Profile', sell: 'Sell', other: 'Other' })[pageKey];
    authenticatedFetch('/api/stats/activity-history', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'page_view', section, pageKey }),
    }).catch(() => {});
  }, [currentUser?._id, currentUser?.shareDetailedActivityWithAdmins, location.pathname]);

  useEffect(() => {
    if (!currentUser?._id || currentUser.shareLoginGpsArea !== true || !navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      authenticatedFetch('/api/stats/login-area', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ latitude: coords.latitude, longitude: coords.longitude }),
      }).catch(() => {});
    }, () => {}, { enableHighAccuracy: false, maximumAge: 5 * 60 * 1000, timeout: 10000 });
  }, [currentUser?._id, currentUser?.shareLoginGpsArea]);

  const hideFooterPaths = [
    '/host-dashboard',
    '/pro',
    '/host-earnings',
    '/host-tools',
    '/for-business',
    '/become',
    '/help-center',
    '/ai-help-center',
    '/loopbot',
    '/cookies',
    '/privacy',
    '/trust',
    '/terms',
    '/host',
    // App-style pages — no footer needed
    '/wishlist',
    '/profile',
    '/dashboard',
    '/calendar',
    '/planner',
    '/settings',
    '/notifications',
    '/my-orders',
    '/my-food-orders',
    '/food-orders',
    '/my-loopout',
    '/messages',
    '/inbox',
    '/admin/verification',
    '/shuttles',
    '/shuttle',
    '/transport',
    '/work-now',
    '/mechanic-assist/register',
    '/tyre-assist/register',
  ];
  const hideHeaderPaths = [
    '/sign-in',
    '/sign-up',
    '/forgot-password',
    '/shuttles',
    '/shuttle',
    '/transport',
    '/calendar',
    '/schedule',
    '/host-dashboard',
    '/pro',
    '/host-earnings',
    '/host-tools',
    '/for-business',
    '/become',
    '/hosting-menu',
    '/hosting-resources',
    '/cookies',
    '/privacy',
    '/trust',
    '/terms',
    '/host',
    '/search',
    '/listing-home-page',
    '/helper-home-page',
    '/event-home-page',
    '/service-home-page',
    '/upcoming-bookings',
    '/my-bookings',
    '/upcoming',
    '/work-now',
    '/mechanic-assist/register',
    '/tyre-assist/register',
    '/wishlist',
    '/notifications',
    '/settings',
    '/micro-gigs',
    '/gigs',
    '/neighborhood-gigs',
    '/my-orders',
    '/my-food-orders',
    '/food-orders',
    '/my-loopout',
    '/messages',
    '/inbox',
    '/admin/verification'
  ];

  const specializedHelperPaths = [
    '/helper', '/photography', '/beauty', '/barber', '/tattoo', '/chef', '/carwash', '/privatetutor', '/listing', '/property', '/rent', '/listings', '/sneaker', '/washingmat', '/animals', '/sell-item'
  ];

  const isSpecializedPage = specializedHelperPaths.some(path => location.pathname.startsWith(path));
  const isStoragePage = location.pathname.startsWith('/storage/');
  const isCreateListingPage = location.pathname.includes('create-listing');
  // Hide header on /:userId/listings and /:userId/list (dynamic user listing pages)
  const isUserListingsPage = /^\/[a-f0-9]{24}\/(listings|list)(\/.*)?$/.test(location.pathname);
  const isUserProfilePage = location.pathname.startsWith('/user/') || location.pathname.startsWith('/user-profile/');
  const isFoodPage = location.pathname.startsWith('/food') || location.pathname.startsWith('/lunch');
  const isInboxPage = location.pathname.startsWith('/messages') || location.pathname.startsWith('/inbox');
  const isAdminPage = location.pathname.startsWith('/admin');
  const isShuttlePage = location.pathname.startsWith('/shuttle') || location.pathname.startsWith('/transport');
  const isTaxiPage = location.pathname === '/taxi';
  const isMyLoopOutPage = location.pathname === '/my-loopout';
  const isHomePage = location.pathname === '/';
  const hideHeader = hideHeaderPaths.includes(location.pathname) || isSpecializedPage || isStoragePage || isCreateListingPage || isUserListingsPage || isUserProfilePage || isFoodPage || isInboxPage || isAdminPage || isShuttlePage || isTaxiPage;
  // Footer carries required legal links (Privacy, Terms) — keep it reachable
  // even on specialized detail pages, which only suppress the top Header.
  const isListingsPage = location.pathname.startsWith('/listings') || isUserListingsPage;
  const hideFooter =
    hideFooterPaths.includes(location.pathname) ||
    isStoragePage ||
    isCreateListingPage ||
    isListingsPage ||
    isInboxPage ||
    isAdminPage ||
    isShuttlePage;
  
  return (
    <div className="loopout-app">
      <GlobalToastHost />
      <OnboardingGuide />
      {isHomePage && <AIAssistantWidget />}
      <NeuralSplash />
      <CompareWidget />

      <ScrollToTop />
      <PhoneNotificationManager />
      <AuthSessionManager />
      {isHomePage && currentUser?.offeringType === 'services' && <EmergencySOS />}
      {!hideHeader && <Header />}
      <div className={`${hideHeader ? 'app-route-content' : 'app-route-content app-route-content-with-header'}${isHomePage ? ' bg-white dark:bg-gray-950 home-route-content' : ''}${location.pathname === '/dashboard' || location.pathname === '/admin/verification' ? ' dashboard-route-content' : ''}${location.pathname === '/profile' ? ' profile-route-content' : ''}`}>
        <RouteErrorBoundary resetKey={`${location.pathname}${location.search}`}>
          <Suspense fallback={<NeuralLoader fullScreen={true} />}>
            <AnimatedRoutes />
          </Suspense>
        </RouteErrorBoundary>
      </div>
      {!isStoragePage && !isInboxPage && !isAdminPage && !isShuttlePage && !isTaxiPage && location.pathname !== '/work-now' && <BottomNav />}
      {!hideFooter && <Footer />}
    </div>
  );
}

export default function App() {
  const { currentUser } = useSelector((state) => state.user);
  const dispatch = useDispatch();
  const initialSessionCheckDone = useRef(false);

  // Validate persisted session once on initial application load / rehydration
  useEffect(() => {
    if (initialSessionCheckDone.current) return;
    initialSessionCheckDone.current = true;

    const validateTokenOnMount = async () => {
      if (!currentUser) return;
      try {
        const res = await authenticatedFetch('/api/auth/validate-token', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' }
        });
        
        if (!res.ok) return;

        const data = await res.json();
        if (data && data.valid === false) {
          clearPersistedSessionToken();
          dispatch(signOutUserSuccess());
          return;
        }

        if (data && data.valid && (data.token || data.access_token)) {
          persistSessionToken(data);
        }
      } catch (error) {
        console.error('Initial session check failed:', error);
      }
    };

    validateTokenOnMount();
  }, [dispatch, currentUser]);

  // Hydrate database wishlist whenever logged in user changes
  useEffect(() => {
    if (!currentUser?._id) return;
    getWishlistBackend()
      .then((items) => {
        if (Array.isArray(items)) {
          dispatch(setWishlistCount(items.length));
        }
      })
      .catch((err) => {
        console.warn('Wishlist hydration error:', err?.message);
      });
  }, [dispatch, currentUser?._id]);

  return (
    <HelmetProvider>
      <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <AppContent />
      </BrowserRouter>
    </HelmetProvider>
  );
}
