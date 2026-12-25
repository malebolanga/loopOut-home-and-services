/* eslint-disable no-unused-vars */
import { showToast } from '../utils/toast';
import React, { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { Link, useNavigate } from 'react-router-dom';
import { Star, Sparkles, MapPin, Edit2, Trash2, Home as HomeIcon } from 'lucide-react';
import { canCreateListings } from '../utils/offeringPermissions';
import { authenticatedFetch } from '../utils/authenticatedFetch';

function ListingImage({ src, alt }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  if (!src || failed) {
    return <div role="img" aria-label={`${alt || 'Listing'} image unavailable`} className="flex aspect-[4/3] items-center justify-center bg-slate-100 text-slate-300"><HomeIcon className="h-12 w-12" aria-hidden="true" /></div>;
  }
  return <img src={src} alt={alt || 'Property listing'} onError={() => setFailed(true)} loading="lazy" className="aspect-[4/3] w-full bg-slate-100 object-cover" />;
}

const ListingTypeConfig = {
  rent: {
    label: 'Long Rent',
    icon: '🏠',
    style: 'bg-blue-100 text-blue-800',
    gradient: 'from-blue-400 to-blue-600',
  },
  sale: {
    label: 'Sale',
    icon: '💰',
    style: 'bg-green-100 text-green-800',
    gradient: 'from-green-400 to-green-600',
  },
  land: {
    label: 'Land',
    icon: '🌳',
    style: 'bg-amber-100 text-amber-800',
    gradient: 'from-amber-400 to-amber-600',
  },
  office: {
    label: 'Per Hour',
    icon: '🏢',
    style: 'bg-purple-100 text-purple-800',
    gradient: 'from-purple-400 to-purple-600',
  },
  over: {
    label: 'Short Term',
    icon: '🏨',
    style: 'bg-rose-100 text-rose-800',
    gradient: 'from-rose-400 to-rose-600',
  },
};

export default function PropertyListings() {
  const navigate = useNavigate();
  const { currentUser } = useSelector((state) => state.user);
  const [deletingId, setDeletingId] = useState(null);
  const [userListings, setUserListings] = useState([]);
  const [selectedTypes, setSelectedTypes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [favorites, setFavorites] = useState([]);
  const [sortBy, setSortBy] = useState('newest');

  const fetchListings = async () => {
    try {
      const res = await fetch(`/api/user/listings/${currentUser._id}`, {
        credentials: 'include',
      });
      const data = await res.json();
      
      if (res.ok) {
        const listingData = Array.isArray(data.listings) ? data.listings : Array.isArray(data) ? data : [];
        const sortedListings = [...listingData].sort(
          (a, b) => new Date(b.createdAt) - new Date(a.createdAt)
        );
        setUserListings(sortedListings);
        setLoadError('');
      } else {
        setLoadError(data.message || 'Your listings could not be loaded. Please try again.');
      }
    } catch (error) {
      console.error('Fetch error:', error);
      setLoadError('Your listings could not be loaded. Check your connection and try again.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  const refreshListings = () => {
    setRefreshing(true);
    fetchListings();
  };

  const toggleTypeFilter = (type) => {
    setSelectedTypes((prev) =>
      prev.includes(type) ? prev.filter((t) => t !== type) : [...prev, type]
    );
  };

  const toggleFavorite = (listingId) => {
    setFavorites(prev => 
      prev.includes(listingId) 
        ? prev.filter(id => id !== listingId) 
        : [...prev, listingId]
    );
  };

  const handleDelete = async (listingId) => {
    if (!window.confirm('Are you sure you want to permanently delete this listing? This action cannot be undone.')) return;
    
    try {
      setDeletingId(listingId);
      const res = await authenticatedFetch(`/api/listing/delete/${listingId}`, {
        method: 'DELETE',
      });
  
      const data = await res.json();
      
      if (!res.ok) throw new Error(data.message || 'Failed to delete listing');
  
      setUserListings(prev => prev.filter(l => l._id !== listingId));
    } catch (error) {
      console.error('Delete error:', error);
      showToast(error.message || 'Failed to delete listing');
    } finally {
      setDeletingId(null);
    }
  };
  
  useEffect(() => {
    setLoading(true);
    const timer = setTimeout(() => {
      if (currentUser?._id) fetchListings();
      else {
        setLoading(false);
        setLoadError('Sign in to manage your listings.');
      }
    }, 800);
    return () => clearTimeout(timer);
  }, [currentUser?._id]);

  // Sort listings based on selected option
  const sortedListings = [...userListings].sort((a, b) => {
    switch (sortBy) {
      case 'price-high':
        return (Number(b.regularPrice) || 0) - (Number(a.regularPrice) || 0);
      case 'price-low':
        return (Number(a.regularPrice) || 0) - (Number(b.regularPrice) || 0);
      case 'newest':
        return new Date(b.createdAt) - new Date(a.createdAt);
      case 'oldest':
        return new Date(a.createdAt) - new Date(b.createdAt);
      default:
        return 0;
    }
  });

  const filteredListings = selectedTypes.length > 0
    ? sortedListings.filter((l) => selectedTypes.includes(l.type))
    : sortedListings;

  if (loading) {
    return (
      <div className="min-h-screen from-gray-50 to-gray-100 py-12 px-4 sm:px-6 lg:px-8 flex items-center justify-center">
        <div className="max-w-md mx-auto text-center">
          <div className="relative inline-block mb-6">
            <div className="w-24 h-24 rounded-full bg-blue-50 flex items-center justify-center mx-auto">
              <span className="text-3xl">🏡</span>
            </div>
            <div className="absolute -inset-2 border-4 border-blue-100 rounded-full animate-spin-slow opacity-70"></div>
          </div>
          <h1 className="text-3xl font-bold text-gray-800 dark:text-white mb-3 font-sans">
            Loading Your Properties
          </h1>
          <div className="flex justify-center mb-6">
            <span className="text-2xl text-blue-500 animate-spin">⏳</span>
          </div>
          <p className="text-gray-500 dark:text-white text-lg">
            Preparing your property portfolio...
          </p>
          <div className="mt-8 w-full bg-gray-200 rounded-full h-1.5">
            <div 
              className="bg-blue-500 h-1.5 rounded-full animate-progress" 
              style={{ width: '70%' }}
            ></div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      {/* Header */}
      <div className="p-2 z-30 bg-white/95 backdrop-blur-sm py-4 border-b border-gray-100 dark:border-gray-800 shadow-sm">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
          <div>
            <h1 className="text-2xl sm:text-3xl font-semibold text-gray-900 dark:text-white tracking-tight flex items-center gap-2">
              <span className="text-2xl">📋</span>
              Your listings
            </h1>
            <p className="mt-1.5 text-sm text-gray-500 dark:text-white flex items-center gap-1.5">
              <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-gray-100 dark:bg-gray-800 text-xs font-medium text-gray-600 dark:text-white">
                {filteredListings.length} of {userListings.length} {userListings.length === 1 ? 'property' : 'properties'}
              </span>
              <span>•</span>
              <span>Your listings and details</span>
            </p>
          </div>
          
          <div className="flex flex-wrap items-center gap-2 p-2">
            <div className="relative">
              <select 
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                className="py-2 pl-3 pr-10 text-sm border border-gray-200 dark:border-gray-800 rounded-lg focus:ring-2 focus:ring-rose-500 focus:border-rose-500"
              >
                <option value="newest">🆕 Newest First</option>
                <option value="oldest">📅 Oldest First</option>
                <option value="price-high">💰 Price: High to Low</option>
                <option value="price-low">💲 Price: Low to High</option>
              </select>
            </div>
            
            <button
              onClick={refreshListings}
              className="p-2.5 rounded-lg bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors shadow-xs"
              disabled={refreshing}
              aria-label="Refresh listings"
            >
              <span className={`text-gray-500 dark:text-white ${refreshing ? 'animate-spin' : ''}`}>🔄</span>
            </button>
            {canCreateListings(currentUser) && <Link to={currentUser?._id ? `/${currentUser._id}/create-listing` : '/sign-in'} className="rounded-full bg-rose-500 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-rose-600">Add listing</Link>}
          </div>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="bg-white/95 backdrop-blur-sm py-3 border-b border-gray-100 dark:border-gray-800 shadow-xs">
        <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4">
          <div className="flex items-center gap-3 text-gray-500 dark:text-white shrink-0">
            <span className="text-gray-400">🔍</span>
            <span className="text-xs font-medium uppercase tracking-wider">Filter By Type</span>
          </div>
          
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setSelectedTypes([])}
              aria-pressed={selectedTypes.length === 0}
              className={`flex items-center gap-2 px-3 py-2 rounded-lg transition ${selectedTypes.length === 0 ? 'bg-slate-900 text-white' : 'text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800'}`}
            >
              <span className="text-sm font-medium">All listings</span>
            </button>
            {Object.entries(ListingTypeConfig).map(([type, config]) => (
              <button
                key={type}
                onClick={() => toggleTypeFilter(type)}
                className={`
                  flex items-center gap-2 px-3 py-2 rounded-lg transition-all duration-200 relative
                  ${selectedTypes.includes(type)
                    ? 'bg-rose-100/80 text-rose-600 shadow-sm'
                    : 'text-gray-500 dark:text-white hover:text-gray-700 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-gray-800/50'
                  }
                   focus:outline-none focus:ring-2 focus:ring-rose-400/30
                `}
                aria-label={config.label}
              >
                <span className="text-base">{config.icon}</span>
                <span className="text-sm font-medium">{config.label}</span>
                {selectedTypes.includes(type) && (
                  <span className="absolute -top-1 -right-1 w-2 h-2 bg-rose-500 rounded-full border border-white"></span>
                )}
              </button>
            ))}
          </div>
        </div>
      </div>

      {loadError && <div role="alert" className="mt-5 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{loadError}</div>}

      {/* Listings Grid */}
      <div className="mt-6 grid grid-cols-1 gap-5 p-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {filteredListings.map((listing) => {
          const typeConfig = ListingTypeConfig[listing.type] || { label: listing.type || 'Property', style: 'bg-slate-100 text-slate-700' };
          const pricePeriod = listing.pricePeriod || listing.period || (listing.type === 'rent' ? 'month' : '');
          return (
            <article key={listing._id} className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm transition hover:shadow-md dark:border-gray-800 dark:bg-gray-900">
              <Link to={`/listing/${listing._id}`} className="block focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-rose-500" aria-label={`View ${listing.name}`}>
                <div className="relative overflow-hidden">
                  <ListingImage src={listing.imageUrls?.[0]} alt={listing.name} />
                  <span className={`absolute left-3 top-3 rounded-full px-3 py-1 text-xs font-semibold ${typeConfig.style}`}>{typeConfig.label}</span>
                  {listing.isPromoted && <span className="absolute right-3 top-3 rounded-full bg-white/95 px-3 py-1 text-xs font-semibold text-slate-700">Promoted</span>}
                </div>
              </Link>
              <div className="p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <Link to={`/listing/${listing._id}`} className="block truncate text-base font-semibold text-slate-900 hover:text-rose-600 dark:text-white">{listing.name}</Link>
                    <p className="mt-1 flex items-center gap-1 truncate text-sm text-slate-500 dark:text-slate-400"><MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />{listing.address || listing.near || 'Location not provided'}</p>
                  </div>
                  {Number(listing.rating) > 0 && <span className="inline-flex shrink-0 items-center gap-1 text-sm font-medium text-slate-700 dark:text-slate-200"><Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" aria-hidden="true" />{Number(listing.rating).toFixed(1)}</span>}
                </div>
                <p className="mt-3 text-lg font-semibold text-slate-900 dark:text-white">R{Number(listing.regularPrice || 0).toLocaleString()}<span className="ml-1 text-sm font-normal text-slate-500 dark:text-slate-400">{pricePeriod ? `/ ${pricePeriod}` : ''}</span></p>
                <div className="mt-4 flex items-center gap-2 border-t border-slate-100 pt-3 dark:border-gray-800">
                  <Link to={`/listing/${listing._id}`} className="flex-1 rounded-full bg-slate-900 px-3 py-2 text-center text-sm font-semibold text-white transition hover:bg-slate-700">View</Link>
                  <button type="button" onClick={() => navigate(`/update-listing/${listing._id}`)} className="inline-flex items-center gap-1 rounded-full border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-gray-700 dark:text-slate-200 dark:hover:bg-gray-800"><Edit2 className="h-4 w-4" aria-hidden="true" />Edit</button>
                  <button type="button" onClick={() => handleDelete(listing._id)} disabled={deletingId === listing._id} aria-label={`Delete ${listing.name}`} className="inline-flex items-center justify-center rounded-full border border-rose-200 px-3 py-2 text-sm font-semibold text-rose-600 transition hover:bg-rose-50 disabled:opacity-50"><Trash2 className="h-4 w-4" aria-hidden="true" />{deletingId === listing._id ? <span className="ml-1">Deleting…</span> : null}</button>
                </div>
              </div>
            </article>
          );
        })}
      </div>

      {/* Empty State */}
      {filteredListings.length === 0 && !loadError && (
        <div className="text-center py-16 rounded-xl bg-gray-50 dark:bg-gray-800 mt-6">
          <div className="w-24 h-24 mx-auto mb-4 rounded-full bg-rose-50 flex items-center justify-center">
            <span className="text-4xl">🏡</span>
          </div>
          <h2 className="text-xl font-medium text-gray-700 dark:text-white">
            {userListings.length === 0 ? 'No properties yet' : 'No matching properties'}
          </h2>
          <p className="text-gray-500 dark:text-white mt-2 max-w-md mx-auto">
            {userListings.length === 0
              ? 'Get started by adding your first property listing'
              : 'Try adjusting your filters'}
          </p>
          {canCreateListings(currentUser) && <Link
            to={currentUser?._id ? `/${currentUser._id}/create-listing` : '/sign-in'}
            className="inline-flex items-center px-6 py-3 mt-6 border border-transparent text-base font-medium rounded-lg shadow-sm text-white bg-rose-600 hover:bg-rose-700 transition-colors"
          >
            <span className="mr-2 -ml-1">➕</span>
            Create Listing
          </Link>}
        </div>
      )}
    </div>
  );
}
