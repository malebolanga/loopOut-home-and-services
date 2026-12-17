import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Building2, Check, ChevronDown, House, Map, Search, SlidersHorizontal, X } from 'lucide-react';
import MapView from '../components/MapView';
import { AirbnbCard, AirbnbCardSkeleton } from '../components/home/AirbnbCard';
import { resolveApiUrl } from '../utils/apiBaseUrl';

const categories = [
  { id: 'all', label: 'All places', types: [], icon: House },
  { id: 'rent', label: 'Long stays', types: ['rent', 'rent-short', 'rent-long'], icon: House },
  { id: 'overnight', label: 'Overnight', types: ['over', 'hotel', 'guest_house', 'guesthouse'], icon: Building2 },
  { id: 'apartment', label: 'Apartments', types: ['apartment'], icon: Building2 },
  { id: 'resort', label: 'Resorts', types: ['resort'], icon: House },
  { id: 'self-catering', label: 'Self-catering', types: ['land'], icon: House },
  { id: 'sale', label: 'For sale', types: ['sale'], icon: House },
  { id: 'office', label: 'By the hour', types: ['office'], icon: Building2 },
];

const formatPrice = (listing) => Number(listing?.regularPrice ?? listing?.price ?? listing?.discountPrice ?? 0);

const ListingsHomePage = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [activeCategory, setActiveCategory] = useState('all');
  const [listings, setListings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showMap, setShowMap] = useState(false);
  const [searchQuery, setSearchQuery] = useState(searchParams.get('searchTerm') || '');
  const [sortBy, setSortBy] = useState('featured');

  const fetchListings = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await fetch(resolveApiUrl('/api/listing/get?limit=100'));
      if (!response.ok) throw new Error('We could not load the stays right now. Please try again.');
      const data = await response.json();
      setListings(Array.isArray(data) ? data : Array.isArray(data?.listings) ? data.listings : []);
    } catch (fetchError) {
      setError(fetchError.message || 'We could not load the stays right now. Please try again.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchListings(); }, [fetchListings]);

  const selectedCategory = categories.find((category) => category.id === activeCategory) || categories[0];
  const filteredListings = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const filtered = listings.filter((listing) => {
      const matchesCategory = selectedCategory.types.length === 0
        || selectedCategory.types.includes(String(listing.type || '').toLowerCase());
      const searchableText = [listing.name, listing.description, listing.location, listing.address]
        .filter(Boolean).join(' ').toLowerCase();
      return matchesCategory && (!query || searchableText.includes(query));
    });

    return filtered.sort((a, b) => {
      if (sortBy === 'price-low') return formatPrice(a) - formatPrice(b);
      if (sortBy === 'price-high') return formatPrice(b) - formatPrice(a);
      if (sortBy === 'rating') return Number(b.rating || 0) - Number(a.rating || 0);
      return Number(Boolean(b.featured)) - Number(Boolean(a.featured))
        || new Date(b.createdAt || 0) - new Date(a.createdAt || 0);
    });
  }, [listings, searchQuery, selectedCategory, sortBy]);

  const openListing = (path) => navigate(path);

  return (
    <div className="app-safe-top app-safe-content-bottom min-h-screen bg-white pb-32 text-slate-950 dark:bg-gray-950 dark:text-white">
      <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/95 backdrop-blur-xl dark:border-gray-800 dark:bg-gray-950/95">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3 py-3 sm:py-4">
            <button type="button" onClick={() => navigate('/')} aria-label="Back to LoopOut home" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-slate-200 text-slate-700 transition hover:bg-slate-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-gray-900">
              <ArrowLeft className="h-5 w-5" />
            </button>
            <div className="min-w-0 flex-1">
              <label htmlFor="listing-search" className="sr-only">Search stays and properties</label>
              <div className="flex h-11 items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-4 transition focus-within:border-slate-400 focus-within:bg-white focus-within:ring-2 focus-within:ring-rose-100 dark:border-gray-700 dark:bg-gray-900 dark:focus-within:border-gray-500 dark:focus-within:ring-0">
                <Search className="h-4 w-4 shrink-0 text-slate-500" />
                <input id="listing-search" type="search" value={searchQuery} onChange={(event) => setSearchQuery(event.target.value)} placeholder="Where do you want to stay?" className="min-w-0 flex-1 bg-transparent text-sm text-slate-900 outline-none placeholder:text-slate-500 dark:text-white dark:placeholder:text-gray-400" />
                {searchQuery && <button type="button" onClick={() => setSearchQuery('')} aria-label="Clear search" className="rounded-full p-1 text-slate-500 hover:bg-slate-200 dark:hover:bg-gray-800"><X className="h-4 w-4" /></button>}
              </div>
            </div>
            <label className="hidden shrink-0 items-center gap-2 rounded-full border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700 dark:border-gray-700 dark:text-gray-200 sm:flex">
              <SlidersHorizontal className="h-4 w-4" />
              <span className="sr-only">Sort places</span>
              <select value={sortBy} onChange={(event) => setSortBy(event.target.value)} className="max-w-36 cursor-pointer bg-transparent outline-none dark:bg-gray-950">
                <option value="featured">Recommended</option>
                <option value="price-low">Price: low to high</option>
                <option value="price-high">Price: high to low</option>
                <option value="rating">Top rated</option>
              </select>
              <ChevronDown className="h-3.5 w-3.5" />
            </label>
          </div>

          <nav aria-label="Stay categories" className="-mx-4 overflow-x-auto px-4 scrollbar-hide sm:mx-0 sm:px-0">
            <div className="flex min-w-max items-center gap-6 sm:gap-8">
              {categories.map(({ id, label, icon: Icon }) => {
                const active = activeCategory === id;
                return (
                  <button key={id} type="button" onClick={() => setActiveCategory(id)} aria-pressed={active} className={`group flex min-h-12 items-center gap-2 rounded-full px-4 text-sm font-bold transition-colors sm:min-h-12 ${active ? 'bg-slate-100 text-slate-950 dark:bg-gray-800 dark:text-white' : 'text-slate-500 hover:bg-slate-50 hover:text-slate-900 dark:text-gray-400 dark:hover:bg-gray-900 dark:hover:text-white'}`}>
                    <Icon className={`h-4 w-4 ${active ? 'text-rose-600' : 'text-slate-400 group-hover:text-slate-600 dark:group-hover:text-gray-200'}`} />{label}
                  </button>
                );
              })}
            </div>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 pb-8 pt-6 sm:px-6 sm:pt-8 lg:px-8">
        <section className="mb-5 flex flex-wrap items-end justify-between gap-3 sm:mb-7">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-rose-600">LoopOut stays</p>
            <h1 className="mt-1 text-2xl font-black tracking-tight sm:text-3xl">Find a place to stay</h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-gray-400">Rooms, homes, and stays shared by local hosts.</p>
          </div>
          <div className="flex items-center gap-2">
            <label className="flex h-10 items-center gap-2 rounded-full border border-slate-200 px-3 text-xs font-semibold text-slate-700 dark:border-gray-700 dark:text-gray-200 sm:hidden">
              <SlidersHorizontal className="h-3.5 w-3.5" /><span className="sr-only">Sort places</span>
              <select value={sortBy} onChange={(event) => setSortBy(event.target.value)} className="max-w-32 bg-transparent outline-none dark:bg-gray-950">
                <option value="featured">Recommended</option><option value="price-low">Price: low</option><option value="price-high">Price: high</option><option value="rating">Top rated</option>
              </select>
            </label>
            <button type="button" onClick={() => setShowMap((visible) => !visible)} aria-pressed={showMap} className={`inline-flex h-10 items-center gap-2 rounded-full border px-4 text-xs font-bold transition ${showMap ? 'border-slate-950 bg-slate-950 text-white dark:border-white dark:bg-white dark:text-slate-950' : 'border-slate-300 bg-white text-slate-800 hover:border-slate-900 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100'}`}>
              {showMap ? <Check className="h-4 w-4" /> : <Map className="h-4 w-4" />}{showMap ? 'Map on' : 'Show map'}
            </button>
          </div>
        </section>

        {showMap && (
          <section aria-label="Map of places" className="mb-6 h-[42svh] min-h-[280px] overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 dark:border-gray-800 dark:bg-gray-900 lg:h-[56svh]">
            <MapView items={filteredListings} searchType="properties" location={searchQuery || 'South Africa'} onItemClick={(listing) => navigate(`/listing/${listing._id}`)} />
          </section>
        )}

        <div className="mb-4 flex items-center justify-between gap-3">
          <p className="text-sm font-semibold text-slate-700 dark:text-gray-300">{loading ? 'Finding places…' : `${filteredListings.length} ${filteredListings.length === 1 ? 'place' : 'places'} to explore`}</p>
          {(searchQuery || activeCategory !== 'all') && <button type="button" onClick={() => { setSearchQuery(''); setActiveCategory('all'); }} className="text-xs font-bold text-rose-700 underline underline-offset-4 dark:text-rose-300">Clear filters</button>}
        </div>

        {error ? (
          <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-900 dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-100">
            <p className="font-bold">Places could not load</p><p className="mt-1">{error}</p>
            <button type="button" onClick={fetchListings} className="mt-3 rounded-full bg-slate-950 px-4 py-2 text-xs font-bold text-white dark:bg-white dark:text-slate-950">Try again</button>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-x-3 gap-y-7 sm:gap-x-5 sm:gap-y-9 lg:grid-cols-3 xl:grid-cols-4">
            {loading
              ? Array.from({ length: 8 }, (_, index) => <AirbnbCardSkeleton key={index} />)
              : filteredListings.map((listing) => <AirbnbCard key={listing._id} item={listing} type="property" onClick={openListing} showOwner={false} />)}
          </div>
        )}

        {!loading && !error && filteredListings.length === 0 && (
          <div className="mx-auto mt-8 max-w-md rounded-3xl border border-slate-200 bg-slate-50 px-6 py-12 text-center dark:border-gray-800 dark:bg-gray-900">
            <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-white text-slate-500 shadow-sm dark:bg-gray-800"><Search className="h-5 w-5" /></span>
            <h2 className="mt-4 text-lg font-black">No places match yet</h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-gray-400">Try another area or choose a different stay category.</p>
            <button type="button" onClick={() => { setSearchQuery(''); setActiveCategory('all'); }} className="mt-4 rounded-full border border-slate-300 px-4 py-2 text-xs font-bold text-slate-800 hover:bg-white dark:border-gray-700 dark:text-gray-100 dark:hover:bg-gray-800">Show all places</button>
          </div>
        )}
      </main>
    </div>
  );
};

export default ListingsHomePage;
