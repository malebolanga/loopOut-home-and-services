import { useEffect, useState, useCallback } from 'react';
import { useSelector } from 'react-redux';
import { useNavigate } from 'react-router-dom';
import { FaSpinner, FaEllipsisH, FaHeart, FaRegHeart, FaChevronDown, FaChevronUp, FaStar, FaBroom, FaUserFriends } from 'react-icons/fa';
import { FiSend } from 'react-icons/fi';
import { authenticatedFetch } from '../utils/authenticatedFetch';

const SERVICE_RATING_CATEGORIES = [
  { field: 'punctualityRating', label: '⏱️ Punctual & on time' }, { field: 'qualityRating', label: '✨ Exceptional quality' },
  { field: 'communicationRating', label: '💬 Great communication' }, { field: 'cleanlinessRating', label: '🧹 Clean & organised' },
  { field: 'respectfulnessRating', label: '🤝 Friendly & respectful' }, { field: 'valueRating', label: '💰 Great value' },
  { field: 'recommendationRating', label: '⭐ Highly recommended' }
];
const CAR_WASH_RATING_CATEGORIES = [
  { field: 'tyresRating', label: '🛞 Tyres' }, { field: 'interiorRating', label: '🪑 Interior' },
  { field: 'exteriorRating', label: '✨ Exterior & body' }, { field: 'dashboardRating', label: '🧽 Dashboard' },
  { field: 'windowsRating', label: '🪟 Windows' }, { field: 'matsRating', label: '🧹 Mats & carpets' },
  { field: 'serviceCommunicationRating', label: '💬 Communication' }
];
const ALL_SERVICE_RATING_CATEGORIES = [...SERVICE_RATING_CATEGORIES, ...CAR_WASH_RATING_CATEGORIES];

const Comments = ({ serviceId, listingId, maxComments = 3, onTotalComments, showSummary = false, cardStyle = false, readOnly = false, horizontalStyle = false, categoryMode = 'service', hideEmptyState = false, externalRefreshTrigger = 0 }) => {
  const navigate = useNavigate();
  const isService = !!serviceId;
  const activeRatingCategories = categoryMode === 'carwash' ? CAR_WASH_RATING_CATEGORIES : SERVICE_RATING_CATEGORIES;
  const entityId = serviceId || listingId;
  
  const { currentUser } = useSelector((state) => state.user);
  const [hasBooked, setHasBooked] = useState(false);
  const [completedBookingId, setCompletedBookingId] = useState('');
  const [isCheckingBooking, setIsCheckingBooking] = useState(true);
  const [comments, setComments] = useState([]);
  const [commentContent, setCommentContent] = useState('');
  const [focusedInput, setFocusedInput] = useState(null);
  const [replyingTo, setReplyingTo] = useState(null);
  const [replyContent, setReplyContent] = useState('');
  const [loading, setLoading] = useState({
    comments: false,
    submitting: false,
    liking: false,
    replying: false,
    deleting: false
  });
  const [error, setError] = useState(null);
  const [expandedReplies, setExpandedReplies] = useState({});
  const [refreshTrigger, setRefreshTrigger] = useState(0);
  const [totalComments, setTotalComments] = useState(0);
  const [ratings, setRatings] = useState({
    cleanliness: 0,
    staff: 0,
    overall: 0,
    ...Object.fromEntries(ALL_SERVICE_RATING_CATEGORIES.map(({ field }) => [field, 0]))
  });
  const [ratingCounts, setRatingCounts] = useState({});

  const RATING_CATEGORIES = [
    { name: 'Cleanliness', icon: FaBroom, key: 'cleanliness' },
    { name: 'Staff', icon: FaUserFriends, key: 'staff' },
  ];

  const fetchComments = useCallback(async () => {
    if (!entityId) {
      console.log('Skipping fetch: entityId is not available');
      return;
    }
    
    setLoading(prev => ({ ...prev, comments: true }));
    setError(null);
    
    try {
      const url = isService 
        ? maxComments > 0 
          ? `/api/service-comments/${entityId}?limit=${maxComments}`
          : `/api/service-comments/${entityId}?all=true`
        : maxComments > 0 
          ? `/api/comment/${entityId}?limit=${maxComments}`
          : `/api/comment/${entityId}`;
      
      const res = await fetch(url);
      
      if (!res.ok) {
        const contentType = res.headers.get('content-type') || '';
        let errorMsg = 'Failed to fetch comments';
        if (contentType.includes('application/json')) {
          const errorData = await res.json();
          errorMsg = errorData.message || errorMsg;
        }
        throw new Error(errorMsg);
      }
      
      const data = await res.json();
      setComments(data.comments || []);
      setTotalComments(data.totalComments || 0);
      setRatingCounts(data.ratingCounts || {});
      
      if (data.ratings) {
        setRatings({
          cleanliness: data.ratings.cleanliness || 0,
          staff: data.ratings.staff || 0,
          overall: data.ratings.overall || 0,
          ...Object.fromEntries(ALL_SERVICE_RATING_CATEGORIES.map(({ field }) => [field, Number(data.ratings[field]) || 0]))
        });
      }

      if (onTotalComments) onTotalComments(data.totalComments || 0);

    } catch (err) {
      setError(err.message);
      console.error('Fetch comments error:', err);
    } finally {
      setLoading(prev => ({ ...prev, comments: false }));
    }
  }, [entityId, isService, maxComments, onTotalComments]);

  useEffect(() => {
    if (!entityId) {
      console.error('Entity ID is required');
      return;
    }
    fetchComments();
  }, [fetchComments, refreshTrigger, externalRefreshTrigger, entityId]);

  const checkBookingStatus = useCallback(async () => {
    if (!currentUser?._id || !entityId) {
      setIsCheckingBooking(false);
      return;
    }
    try {
      const res = await authenticatedFetch(`/api/bookings/user/${currentUser._id}`);
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data)) {
          const completedBooking = data.find(b =>
            (b.listing?._id === entityId || b.service?._id === entityId || b.helper?._id === entityId || b.event?._id === entityId) &&
            String(b.status || '').toLowerCase() === 'completed'
          );
          setCompletedBookingId(String(completedBooking?._id || ''));
          setHasBooked(Boolean(completedBooking));
        }
      }
    } catch (err) {
      console.error('Error checking booking status:', err);
    } finally {
      setIsCheckingBooking(false);
    }
  }, [currentUser?._id, entityId]);

  useEffect(() => {
    checkBookingStatus();
  }, [checkBookingStatus]);

  const handleSubmitComment = async (e) => {
    e.preventDefault();
    setError(null);
    
    if (!commentContent.trim()) {
      setError('Comment cannot be empty');
      return;
    }

    if (!currentUser) {
      setError('You must be logged in to comment');
      return;
    }

    try {
      setLoading(prev => ({ ...prev, submitting: true }));
      
      const endpoint = isService ? '/api/service-comments' : '/api/comment';
      const body = isService
        ? JSON.stringify({
            content: commentContent,
            bookingId: completedBookingId,
            serviceId: entityId,
            userName: currentUser.username,
            userAvatar: currentUser.avatar || '/default-avatar.jpg'
          })
        : JSON.stringify({
            content: commentContent,
            listingId: entityId,
            userName: currentUser.username,
            userAvatar: currentUser.avatar || '/default-avatar.jpg'
          });
      
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${currentUser.token}`
        },
        body
      });

      const responseData = await res.json();
      
      if (!res.ok) {
        throw new Error(responseData.message || 'Failed to post comment');
      }

      setCommentContent('');
      setRefreshTrigger(prev => prev + 1);
    } catch (err) {
      setError(err.message || 'Failed to post comment');
      console.error('Post comment error:', err);
    } finally {
      setLoading(prev => ({ ...prev, submitting: false }));
    }
  };

  const handleLikeComment = async (commentId) => {
    if (!currentUser) {
      setError('You must be logged in to like comments');
      return;
    }

    try {
      setLoading(prev => ({ ...prev, liking: true }));
      
      const endpoint = isService 
        ? `/api/service-comments/like/${commentId}`
        : `/api/comment/like/${commentId}`;
      
      const res = await fetch(endpoint, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${currentUser.token}`
        }
      });

      const responseData = await res.json();
      
      if (!res.ok) {
        throw new Error(responseData.message || 'Failed to like comment');
      }

      setComments(prev => prev.map(comment => {
        if (comment._id === commentId) {
          const isLiked = comment.likes?.includes(currentUser._id);
          return {
            ...comment,
            likes: isLiked 
              ? comment.likes.filter(id => id !== currentUser._id)
              : [...(comment.likes || []), currentUser._id]
          };
        }
        
        if (comment.replies && comment.replies.some(reply => reply._id === commentId)) {
          const updatedReplies = comment.replies.map(reply => {
            if (reply._id === commentId) {
              const isLiked = reply.likes?.includes(currentUser._id);
              return {
                ...reply,
                likes: isLiked 
                  ? reply.likes.filter(id => id !== currentUser._id)
                  : [...(reply.likes || []), currentUser._id]
              };
            }
            return reply;
          });
          
          return {
            ...comment,
            replies: updatedReplies
          };
        }
        
        return comment;
      }));
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(prev => ({ ...prev, liking: false }));
    }
  };

  const handleSubmitReply = async (commentId) => {
    setError(null);
    if (!replyContent.trim()) {
      setError('Reply cannot be empty');
      return;
    }

    if (!currentUser) {
      setError('You must be logged in to reply');
      return;
    }

    try {
      setLoading(prev => ({ ...prev, replying: true }));
      
      const endpoint = isService 
        ? `/api/service-comments/reply/${commentId}`
        : `/api/comment/reply/${commentId}`;
      
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${currentUser.token}`
        },
        body: JSON.stringify({
          content: replyContent,
          userName: currentUser.username,
          userAvatar: currentUser.avatar || '/default-avatar.jpg'
        })
      });

      const responseData = await res.json();
      
      if (!res.ok) {
        throw new Error(responseData.message || 'Failed to post reply');
      }

      setReplyingTo(null);
      setReplyContent('');
      setRefreshTrigger(prev => prev + 1);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(prev => ({ ...prev, replying: false }));
    }
  };

  const handleDeleteComment = async (commentId) => {
    if (!currentUser) return;

    if (!window.confirm('Are you sure you want to delete this comment?')) {
      return;
    }

    try {
      setLoading(prev => ({ ...prev, deleting: true }));
      
      const endpoint = isService 
        ? `/api/service-comments/${commentId}`
        : `/api/comment/${commentId}`;
      
      const res = await fetch(endpoint, {
        method: 'DELETE',
        headers: {
          'Authorization': `Bearer ${currentUser.token}`
        }
      });

      if (!res.ok) {
        const errorData = await res.json();
        throw new Error(errorData.message || 'Failed to delete comment');
      }

      setRefreshTrigger(prev => prev + 1);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(prev => ({ ...prev, deleting: false }));
    }
  };

  const toggleRepliesExpansion = (commentId) => {
    setExpandedReplies(prev => ({
      ...prev,
      [commentId]: !prev[commentId]
    }));
  };

  if (loading.comments && comments.length === 0) {
    return (
      <div className="flex justify-center items-center py-4">
        <FaSpinner className="animate-spin text-xl text-blue-500 mr-2" />
        <span>Loading comments...</span>
      </div>
    );
  }

  if (!entityId) {
    return (
      <div className="text-center py-4 text-gray-500">
        {isService ? 'Service ID not available' : 'Listing ID not available'}
      </div>
    );
  }

  return (
    <div className={cardStyle ? '' : 'mb-6'}>
      {showSummary && !cardStyle && (
        <div className="mb-6 p-5 bg-white rounded-xl shadow-sm border border-gray-100">
          <div className="flex items-center mb-4">
            <span className="text-3xl font-bold">{ratings.overall.toFixed(1)}</span>
            <div className="ml-3">
              <div className="text-sm text-gray-600">out of 5</div>
              <div className="text-gray-600 text-sm">{totalComments} reviews</div>
            </div>
          </div>

          <div className="space-y-3">
            <div>
              <div className="flex justify-between text-sm">
                <span className="text-gray-700">Cleanliness</span>
                <span className="font-medium">{ratings.cleanliness.toFixed(1)}</span>
              </div>
              <div className="h-2 bg-gray-200 rounded-full mt-1">
                <div 
                  className="h-full bg-blue-500 rounded-full" 
                  style={{ width: `${(ratings.cleanliness / 5) * 100}%` }}
                />
              </div>
            </div>
            <div>
              <div className="flex justify-between text-sm">
                <span className="text-gray-700">Staff</span>
                <span className="font-medium">{ratings.staff.toFixed(1)}</span>
              </div>
              <div className="h-2 bg-gray-200 rounded-full mt-1">
                <div 
                  className="h-full bg-blue-500 rounded-full" 
                  style={{ width: `${(ratings.staff / 5) * 100}%` }}
                />
              </div>
            </div>
          </div>
          
          {totalComments > 0 && (
            <div className="mt-4 pt-4 border-t border-gray-100">
              <div className="text-sm text-gray-700">
                Rating per 10 comments: 
                <span className="font-semibold ml-1">
                  {(ratings.overall * 2).toFixed(1)}/10
                </span>
              </div>
              <div className="flex items-center mt-1">
                {[...Array(5)].map((_, i) => (
                  <FaStar 
                    key={i}
                    className={`${
                      i < Math.floor(ratings.overall) 
                        ? 'text-yellow-400' 
                        : ratings.overall % 1 > 0.5 && i === Math.floor(ratings.overall) 
                          ? 'text-yellow-400' 
                          : 'text-gray-300'
                    } mr-1`} 
                  />
                ))}
                <span className="text-xs text-gray-500 ml-2">
                  ({(ratings.overall * 2).toFixed(1)}/10)
                </span>
              </div>
            </div>
          )}
        </div>
      )}

      {error && (
        <div className="mb-4 p-3 bg-red-100 text-red-700 rounded-lg flex justify-between items-center text-sm">
          <span>{error}</span>
          <button 
            onClick={() => setError(null)} 
            className="text-red-700 hover:text-red-900"
            aria-label="Dismiss error"
          >
            &times;
          </button>
        </div>
      )}

      {/* Comment form for non-card style */}
      {!readOnly && !cardStyle && currentUser && (
        isCheckingBooking ? (
          <div className="mb-4 p-4 bg-gray-50 rounded-xl text-center animate-pulse">
            <p className="text-gray-400 text-sm">Verifying booking history...</p>
          </div>
        ) : hasBooked ? (
          <div className="mb-4 bg-white rounded-xl p-4 shadow-sm border border-gray-200">
            <form onSubmit={handleSubmitComment}>
              <div className="flex items-start gap-3">
                <img 
                  src={currentUser.avatar || '/default-avatar.jpg'} 
                  alt={currentUser.username}
                  className="w-9 h-9 rounded-full object-cover flex-shrink-0"
                  onError={(e) => {
                    e.target.src = '/default-avatar.jpg';
                  }}
                />
                <div className="flex-1 bg-gray-100 rounded-2xl px-3 py-2">
                  <textarea
                    value={commentContent}
                    onChange={(e) => setCommentContent(e.target.value)}
                    placeholder="Write a comment..."
                    className="w-full bg-transparent border-none focus:ring-0 resize-none text-gray-800 placeholder-gray-500"
                    rows={1}
                    disabled={loading.submitting}
                    onFocus={() => setFocusedInput('comment')}
                    onBlur={() => setFocusedInput(null)}
                  />
                  {(focusedInput === 'comment' || commentContent) && (
                    <div className="flex justify-end mt-1">
                      <button
                        type="submit"
                        className="bg-blue-500 text-white p-1.5 rounded-full hover:bg-blue-600 disabled:opacity-50 transition-colors"
                        disabled={!commentContent.trim() || loading.submitting}
                      >
                        {loading.submitting ? (
                          <FaSpinner className="animate-spin" />
                        ) : (
                          <FiSend size={16} />
                        )}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </form>
          </div>
        ) : (
          <div className="mb-6 p-5 bg-rose-50 border border-rose-100 rounded-2xl text-center">
             <div className="w-12 h-12 bg-rose-100 rounded-full flex items-center justify-center mx-auto mb-3">
                <FaStar className="text-rose-500 text-xl" />
             </div>
             <h3 className="text-rose-900 font-bold mb-1">Exclusive Review Access</h3>
             <p className="text-gray-600 text-xs px-4 mb-4">Sharing your experience helps the community. Please complete a booking first to unlock reviews for this listing.</p>
             <button 
               onClick={() => navigate(isService ? `/service/${entityId}` : `/listing/${entityId}`)}
               className="px-8 py-2.5 bg-rose-500 text-white rounded-xl text-xs font-black uppercase tracking-widest hover:bg-rose-600 transition-all shadow-lg shadow-rose-200 active:scale-95"
             >
               Book Now
             </button>
          </div>
        )
      )}
      {!readOnly && !cardStyle && !currentUser && (
        <div className="mb-6 p-3 bg-gray-100 rounded-lg text-center">
          <p className="text-gray-600 text-sm">Please <a href="/sign-in" className="text-blue-500 hover:underline">sign in</a> to leave a {isService ? 'review' : 'comment'}</p>
        </div>
      )}

      {/* Comment form for card style */}
      {!readOnly && cardStyle && currentUser && (
        isCheckingBooking ? (
          <div className="mb-4 p-4 bg-gray-50 rounded-xl text-center animate-pulse col-span-full">
            <p className="text-gray-400 text-sm">Verifying booking history...</p>
          </div>
        ) : hasBooked ? (
          <div className="mb-4 bg-white rounded-xl p-4 shadow-sm border border-gray-200">
            <form onSubmit={handleSubmitComment}>
              <div className="flex items-start gap-3">
                <img 
                  src={currentUser.avatar || '/default-avatar.jpg'} 
                  alt={currentUser.username}
                  className="w-9 h-9 rounded-full object-cover flex-shrink-0"
                  onError={(e) => {
                    e.target.src = '/default-avatar.jpg';
                  }}
                />
                <div className="flex-1 bg-gray-100 rounded-2xl px-3 py-2">
                  <textarea
                    value={commentContent}
                    onChange={(e) => setCommentContent(e.target.value)}
                    placeholder="Write a comment..."
                    className="w-full bg-transparent border-none focus:ring-0 resize-none text-gray-800 placeholder-gray-500"
                    rows={1}
                    disabled={loading.submitting}
                    onFocus={() => setFocusedInput('comment')}
                    onBlur={() => setFocusedInput(null)}
                  />
                  {(focusedInput === 'comment' || commentContent) && (
                    <div className="flex justify-end mt-1">
                      <button
                        type="submit"
                        className="bg-blue-500 text-white p-1.5 rounded-full hover:bg-blue-600 disabled:opacity-50 transition-colors"
                        disabled={!commentContent.trim() || loading.submitting}
                      >
                        {loading.submitting ? (
                          <FaSpinner className="animate-spin" />
                        ) : (
                          <FiSend size={16} />
                        )}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </form>
          </div>
        ) : (
          <div className="mb-6 p-5 bg-rose-50 border border-rose-100 rounded-2xl text-center col-span-full">
             <div className="w-12 h-12 bg-rose-100 rounded-full flex items-center justify-center mx-auto mb-3">
                <FaStar className="text-rose-500 text-xl" />
             </div>
             <h3 className="text-rose-900 font-bold mb-1">Exclusive Review Access</h3>
             <p className="text-gray-600 text-xs px-4 mb-4">Sharing your experience helps the community. Please complete a booking first to unlock reviews for this listing.</p>
             <button 
               onClick={() => navigate(isService ? `/service/${entityId}` : `/listing/${entityId}`)}
               className="px-8 py-2.5 bg-rose-500 text-white rounded-xl text-xs font-black uppercase tracking-widest hover:bg-rose-600 transition-all shadow-lg shadow-rose-200 active:scale-95"
             >
               Book Now
             </button>
          </div>
        )
      )}
      {!readOnly && cardStyle && !currentUser && (
        <div className="mb-4 bg-white rounded-xl p-4 shadow-sm border border-gray-200 text-center">
          <p className="text-gray-600 text-sm">Please <a href="/sign-in" className="text-blue-500 hover:underline">sign in</a> to leave a {isService ? 'review' : 'comment'}</p>
        </div>
      )}

      {cardStyle && showSummary && (
        <section className="mb-5" aria-label="Guest mentions">
          <h3 className="mb-3 text-base font-semibold text-slate-900 dark:text-white">What customers appreciated</h3>
          <div className="-mx-1 overflow-x-auto px-1 pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            <div className="flex w-max gap-2">
              {activeRatingCategories.map(({ field, label }) => {
                const [icon, ...name] = label.split(' ');
                return <div key={field} className="flex min-h-[72px] min-w-[156px] items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm shadow-sm dark:border-gray-800 dark:bg-gray-900"><span aria-hidden="true" className="text-lg">{icon}</span><span className="min-w-0 flex-1 font-semibold text-slate-800 dark:text-gray-100">{name.join(' ')}</span><span className="inline-flex h-7 min-w-7 items-center justify-center rounded-lg bg-slate-100 px-2 text-xs font-semibold text-slate-600 dark:bg-gray-800 dark:text-gray-300">{ratingCounts[field] || 0}</span></div>;
              })}
            </div>
          </div>
        </section>
      )}

      <div className={horizontalStyle ? '-mx-1 flex snap-x snap-mandatory gap-3 overflow-x-auto px-1 pb-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden' : `space-y-4 ${cardStyle ? 'grid grid-cols-1 gap-4' : ''}`}>
        {comments.length === 0 && !loading.comments && totalComments === 0 ? (
          hideEmptyState ? null :
          <div className={`text-center py-4 text-gray-500 ${cardStyle ? 'col-span-full' : ''}`}>
            {isService ? 'No reviews yet' : 'No comments yet. Be the first to comment!'}
          </div>
        ) : (
          comments.map(comment => {
            const replyCount = comment.replies?.length || 0;
            const showLimitedReplies = replyCount > 2 && !expandedReplies[comment._id];
            const displayedReplies = showLimitedReplies 
              ? comment.replies.slice(0, 2) 
              : comment.replies || [];
            const reviewDate = new Date(comment.createdAt);
            const reviewDateLabel = reviewDate.toDateString() === new Date().toDateString()
              ? 'Today'
              : reviewDate.toLocaleDateString('en-ZA', { day: 'numeric', month: 'short' });

            return (
              <div 
                key={comment._id} 
                className={cardStyle ? 
                  `min-w-0 bg-white px-4 py-2 dark:bg-gray-950 ${horizontalStyle ? `w-[min(78vw,320px)] shrink-0 snap-start ${categoryMode === 'carwash' ? '' : 'border-r border-slate-200 last:border-r-0 dark:border-gray-800'}` : 'rounded-xl border border-slate-200'}` :
                  'border-b border-gray-100 pb-4 last:border-0'
                }
              >
                <div className="flex items-start gap-3">
                  <img 
                    src={comment.userAvatar || '/default-avatar.jpg'} 
                    alt={comment.userName}
                    className="w-9 h-9 rounded-full object-cover flex-shrink-0"
                    onError={(e) => {
                      e.target.src = '/default-avatar.jpg';
                    }}
                  />
                  <div className="flex-1">
                    <div className={cardStyle ? '' : 'bg-blue-50 rounded-2xl px-3 py-2'}>
                      <div className="flex items-center justify-between">
                        <div><h4 className="font-semibold text-sm text-slate-900 dark:text-white">{comment.userName}</h4><p className="text-xs text-slate-500 dark:text-gray-400">LoopOut customer</p></div>
                        {currentUser?._id === comment.userId && (
                          <button 
                            onClick={() => handleDeleteComment(comment._id)}
                            className="text-gray-400 hover:text-gray-600 transition-colors p-1"
                            disabled={loading.deleting}
                            title="Delete comment"
                          >
                            {loading.deleting ? (
                              <FaSpinner className="animate-spin" size={12} />
                            ) : (
                              <FaEllipsisH size={12} />
                            )}
                          </button>
                        )}
                      </div>
                      <div className="mt-3 flex items-center gap-1.5 text-xs text-slate-600 dark:text-gray-300" aria-label={`${Number(comment.rating || 0).toFixed(1)} out of 5 stars, ${reviewDateLabel}`}>
                        <span className="flex gap-0.5 text-[11px] text-slate-900 dark:text-white" aria-hidden="true">{[1, 2, 3, 4, 5].map((star) => <FaStar key={star} className={star <= Math.round(Number(comment.rating || 0)) ? '' : 'text-slate-300 dark:text-gray-700'} />)}</span>
                        <span>·</span><span>{reviewDateLabel}</span>
                      </div>
                      <p className={`${cardStyle ? 'mt-2' : 'mt-1'} text-gray-700 text-sm whitespace-pre-line break-words`}>
                        {comment.content}
                      </p>
                    </div>
                    
                    {!cardStyle && <div className="mt-1 flex items-center gap-4 ml-2">
                      {!cardStyle && <button
                        onClick={() => handleLikeComment(comment._id)}
                        className={`flex items-center gap-1 text-xs ${comment.likes?.includes(currentUser?._id) ? 'text-blue-500 font-semibold' : 'text-gray-500'} disabled:opacity-50`}
                        disabled={loading.liking}
                      >
                        {comment.likes?.includes(currentUser?._id) ? (
                          <FaHeart size={10} />
                        ) : (
                          <FaRegHeart size={10} />
                        )}
                        Like
                      </button>}
                      {!cardStyle && (
                        <button
                          onClick={() => setReplyingTo(replyingTo === comment._id ? null : comment._id)}
                          className="text-xs text-gray-500 hover:text-gray-700 disabled:opacity-50"
                          disabled={loading.replying}
                        >
                          Reply
                        </button>
                      )}
                      <span className="text-xs text-gray-400">
                        {new Date(comment.createdAt).toLocaleDateString('en-US', {
                          month: 'short',
                          day: 'numeric'
                        })}
                      </span>
                      {comment.likes?.length > 0 && (
                        <span className="text-xs text-gray-500">
                          {comment.likes.length} like{comment.likes.length !== 1 ? 's' : ''}
                        </span>
                      )}
                    </div>}

                    {!cardStyle && replyingTo === comment._id && (
                      <div className="mt-3 ml-2">
                        <div className="flex items-start gap-2">
                          <img 
                            src={currentUser?.avatar || '/default-avatar.jpg'} 
                            alt={currentUser?.username}
                            className="w-8 h-8 rounded-full object-cover flex-shrink-0"
                            onError={(e) => {
                              e.target.src = '/default-avatar.jpg';
                            }}
                          />
                          <div className="flex-1 bg-gray-100 rounded-2xl px-3 py-2">
                            <textarea
                              value={replyContent}
                              onChange={(e) => setReplyContent(e.target.value)}
                              placeholder="Write a reply..."
                              className="w-full bg-transparent border-none focus:ring-0 resize-none text-gray-800 placeholder-gray-500 text-sm"
                              rows={1}
                              disabled={loading.replying}
                            />
                            <div className="flex justify-end gap-2 mt-1">
                              <button
                                onClick={() => setReplyingTo(null)}
                                className="text-xs text-gray-500 hover:text-gray-700 px-2 py-1 rounded"
                                disabled={loading.replying}
                              >
                                Cancel
                              </button>
                              <button
                                onClick={() => handleSubmitReply(comment._id)}
                                className="bg-blue-500 text-white text-xs px-2 py-1 rounded hover:bg-blue-600 disabled:opacity-50 transition-colors"
                                disabled={!replyContent.trim() || loading.replying}
                              >
                                {loading.replying ? 'Posting...' : 'Reply'}
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    )}

                    {!cardStyle && replyCount > 0 && (
                      <div className="mt-2 space-y-3">
                        {displayedReplies.map((reply) => (
                          <div key={reply._id || reply.createdAt} className="flex items-start gap-2">
                            <img 
                              src={reply.userAvatar || '/default-avatar.jpg'} 
                              alt={reply.userName}
                              className="w-8 h-8 rounded-full object-cover flex-shrink-0"
                              onError={(e) => {
                                e.target.src = '/default-avatar.jpg';
                              }}
                            />
                            <div className="flex-1">
                              <div className="bg-blue-50 rounded-2xl px-3 py-2">
                                <div className="flex items-center justify-between">
                                  <span className="font-medium text-xs text-gray-800">{reply.userName}</span>
                                  {currentUser?._id === reply.userId && (
                                    <button 
                                      onClick={() => handleDeleteComment(reply._id)}
                                      className="text-gray-400 hover:text-gray-600 transition-colors p-1"
                                      disabled={loading.deleting}
                                      title="Delete reply"
                                    >
                                      {loading.deleting ? (
                                        <FaSpinner className="animate-spin" size={10} />
                                      ) : (
                                        <FaEllipsisH size={10} />
                                      )}
                                    </button>
                                  )}
                                </div>
                                <p className="mt-1 text-xs text-gray-700 whitespace-pre-line break-words">
                                  {reply.content}
                                </p>
                              </div>
                              <div className="mt-1 flex items-center gap-4 ml-2">
                                <button 
                                  onClick={() => handleLikeComment(reply._id)}
                                  className={`flex items-center gap-1 text-xs ${reply.likes?.includes(currentUser?._id) ? 'text-blue-500 font-semibold' : 'text-gray-500'} disabled:opacity-50`}
                                  disabled={loading.liking}
                                >
                                  {reply.likes?.includes(currentUser?._id) ? (
                                    <FaHeart size={10} />
                                  ) : (
                                    <FaRegHeart size={10} />
                                  )}
                                  Like
                                </button>
                                <span className="text-xs text-gray-400">
                                  {new Date(reply.createdAt).toLocaleDateString('en-US', {
                                    month: 'short',
                                    day: 'numeric'
                                  })}
                                </span>
                                {reply.likes?.length > 0 && (
                                  <span className="text-xs text-gray-500">
                                    {reply.likes.length} like{reply.likes.length !== 1 ? 's' : ''}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        ))}

                        {showLimitedReplies && (
                          <button
                            onClick={() => toggleRepliesExpansion(comment._id)}
                            className="flex items-center text-xs text-blue-500 hover:text-blue-700 font-medium ml-10"
                          >
                            <FaChevronDown size={10} className="mr-1" />
                            View {replyCount - 2} more repl{replyCount - 2 === 1 ? 'y' : 'ies'}
                          </button>
                        )}

                        {replyCount > 2 && expandedReplies[comment._id] && (
                          <button
                            onClick={() => toggleRepliesExpansion(comment._id)}
                            className="flex items-center text-xs text-blue-500 hover:text-blue-700 font-medium ml-10"
                          >
                            <FaChevronUp size={10} className="mr-1" />
                            Show fewer replies
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};

export default Comments;
