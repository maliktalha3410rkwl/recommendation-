import React, { useEffect, useState, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Chart from 'chart.js/auto';
import {
  Sparkles,
  UtensilsCrossed,
  Shirt,
  Compass,
  Bookmark,
  TrendingUp,
  Clock,
  ArrowRight,
  Flame,
  Loader2,
  CheckCircle2,
} from 'lucide-react';
import { apiRequest } from '../services/apiClient';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { useToast } from '../context/ToastContext';

export default function DashboardPage() {
  const { user } = useAuth();
  const { isDark } = useTheme();
  const { success, error } = useToast();
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [dashboardData, setDashboardData] = useState(null);
  const [quickCategory, setQuickCategory] = useState('recipes');
  const [quickInput, setQuickInput] = useState('');
  const [quickGenerating, setQuickGenerating] = useState(false);

  const categoryChartRef = useRef(null);
  const activityChartRef = useRef(null);
  const categoryChartInstance = useRef(null);
  const activityChartInstance = useRef(null);

  const fetchDashboardData = async () => {
    try {
      const data = await apiRequest('/api/dashboard');
      setDashboardData(data);
    } catch (err) {
      error(err.message || 'Failed to load dashboard metrics.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDashboardData();
  }, []);

  // Initialize & update Chart.js instances
  useEffect(() => {
    if (!dashboardData) return;

    const textColor = isDark ? '#94a3b8' : '#64748b';
    const gridColor = isDark ? 'rgba(51, 65, 85, 0.4)' : 'rgba(226, 232, 240, 0.8)';

    // 1. Doughnut Chart: Category Distribution
    if (categoryChartRef.current) {
      if (categoryChartInstance.current) {
        categoryChartInstance.current.destroy();
      }

      const catData = dashboardData.charts?.byCategory ||
        dashboardData.charts?.categoryDistribution || {
          recipes: 0,
          fashion: 0,
          travel: 0,
        };

      categoryChartInstance.current = new Chart(categoryChartRef.current, {
        type: 'doughnut',
        data: {
          labels: ['Recipes', 'Fashion', 'Travel'],
          datasets: [
            {
              data: [catData.recipes, catData.fashion, catData.travel],
              backgroundColor: ['#10b981', '#6366f1', '#14b8a6'],
              borderWidth: 2,
              borderColor: isDark ? '#0f172a' : '#ffffff',
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: {
              position: 'bottom',
              labels: {
                color: textColor,
                boxWidth: 12,
                padding: 16,
                font: { size: 12 },
              },
            },
          },
          cutout: '70%',
        },
      });
    }

    // 2. Line Chart: 7-Day Activity Trend
    if (activityChartRef.current) {
      if (activityChartInstance.current) {
        activityChartInstance.current.destroy();
      }

      const activityData = dashboardData.charts?.last7Days ||
        dashboardData.charts?.activityLast7Days || [];
      const labels = activityData.map((d) => {
        const parts = d.date.split('-');
        return `${parts[1]}/${parts[2]}`;
      });
      const counts = activityData.map((d) => d.count);

      activityChartInstance.current = new Chart(activityChartRef.current, {
        type: 'line',
        data: {
          labels,
          datasets: [
            {
              label: 'Recommendations',
              data: counts,
              borderColor: '#10b981',
              backgroundColor: 'rgba(16, 185, 129, 0.1)',
              tension: 0.35,
              fill: true,
              pointBackgroundColor: '#10b981',
              pointRadius: 4,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: { display: false },
          },
          scales: {
            x: {
              grid: { color: gridColor },
              ticks: { color: textColor, font: { size: 11 } },
            },
            y: {
              beginAtZero: true,
              grid: { color: gridColor },
              ticks: {
                color: textColor,
                font: { size: 11 },
                stepSize: 1,
              },
            },
          },
        },
      });
    }

    return () => {
      if (categoryChartInstance.current) categoryChartInstance.current.destroy();
      if (activityChartInstance.current) activityChartInstance.current.destroy();
    };
  }, [dashboardData, isDark]);

  const handleQuickGenerate = async (e) => {
    e.preventDefault();
    setQuickGenerating(true);
    try {
      const res = await apiRequest('/api/recommend', {
        method: 'POST',
        body: JSON.stringify({
          category: quickCategory,
          freeText: quickInput || '',
          preferences: {},
        }),
      });
      const list = Array.isArray(res.recommendations)
        ? res.recommendations
        : res.recommendation
        ? [res.recommendation]
        : [];
      success(`Generated ${list.length || 1} quick ${quickCategory.slice(0, -1)} recommendation(s)!`);
      // Navigate to corresponding category page with results
      navigate(`/${quickCategory}`, { state: { initialResults: list } });
    } catch (err) {
      error(err.message || 'Quick generate failed. Please try again.');
    } finally {
      setQuickGenerating(false);
    }
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center py-24">
        <Loader2 className="w-8 h-8 text-emerald-600 animate-spin mb-3" />
        <p className="text-sm font-medium text-slate-500">Preparing your personalized dashboard...</p>
      </div>
    );
  }

  const stats = dashboardData?.stats || {
    totalRecommendations: 0,
    savedFavorites: 0,
    mostUsedCategory: 'recipes',
    lastActivity: 'Never',
  };

  const rawToday = dashboardData?.recommendedToday;
  const recommendedToday = Array.isArray(rawToday) ? rawToday[0] : rawToday;
  const recentRecommendations =
    dashboardData?.recent || dashboardData?.recentRecommendations || [];

  return (
    <div className="space-y-8 animate-fade-in pb-12">
      {/* Welcome Banner */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-emerald-600 via-teal-600 to-emerald-800 p-6 sm:p-8 text-white shadow-lg shadow-emerald-900/10">
        <div className="relative z-10 max-w-2xl">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/20 backdrop-blur-xs text-xs font-semibold mb-3">
            <Sparkles className="w-3.5 h-3.5 text-amber-300" />
            AI-Powered Pakistani Lifestyle
          </div>
          <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
            Welcome back, {user?.name || 'Friend'}!
          </h2>
          <p className="mt-2 text-sm text-emerald-50 leading-relaxed max-w-xl">
            Explore authentic Pakistani cuisines, curated outfits, and breathtaking travel itineraries tailored specifically to your taste profile.
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            <Link
              to="/recipes"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white text-emerald-800 hover:bg-emerald-50 font-semibold text-xs transition-colors shadow-sm"
            >
              <UtensilsCrossed className="w-4 h-4" />
              Browse Recipes
            </Link>
            <Link
              to="/fashion"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-700/60 hover:bg-emerald-700 text-white font-semibold text-xs transition-colors backdrop-blur-xs"
            >
              <Shirt className="w-4 h-4" />
              Curate Outfit
            </Link>
            <Link
              to="/travel"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-700/60 hover:bg-emerald-700 text-white font-semibold text-xs transition-colors backdrop-blur-xs"
            >
              <Compass className="w-4 h-4" />
              Plan Trip
            </Link>
          </div>
        </div>
      </div>

      {/* Stat Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider">Total Generated</span>
            <Sparkles className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white">
            {stats.totalRecommendations}
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Personalized queries</p>
        </div>

        <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider">Saved Favorites</span>
            <Bookmark className="w-4 h-4 text-indigo-500" />
          </div>
          <div className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white">
            {stats.savedFavorites}
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Stored in your library</p>
        </div>

        <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider">Top Category</span>
            <TrendingUp className="w-4 h-4 text-teal-500" />
          </div>
          <div className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white capitalize">
            {stats.mostUsedCategory || 'Recipes'}
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Most requested domain</p>
        </div>

        <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider">Last Activity</span>
            <Clock className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-base sm:text-lg font-bold text-slate-900 dark:text-white truncate">
            {stats.lastActivity}
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Recent action timestamp</p>
        </div>
      </div>

      {/* Charts Section */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Category Doughnut */}
        <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="font-bold text-sm text-slate-900 dark:text-white">Recommendations by Category</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">Distribution across lifestyles</p>
            </div>
          </div>
          <div className="h-56 relative flex items-center justify-center">
            <canvas ref={categoryChartRef} />
          </div>
        </div>

        {/* 7-day Line Chart */}
        <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="font-bold text-sm text-slate-900 dark:text-white">Activity (Last 7 Days)</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">Daily recommendation volume</p>
            </div>
          </div>
          <div className="h-56 relative">
            <canvas ref={activityChartRef} />
          </div>
        </div>
      </div>

      {/* Quick Generate Panel */}
      <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs">
        <div className="flex items-center gap-2 mb-4">
          <Flame className="w-5 h-5 text-amber-500" />
          <h3 className="font-bold text-base text-slate-900 dark:text-white">Quick Generate</h3>
        </div>
        <form onSubmit={handleQuickGenerate} className="flex flex-col sm:flex-row gap-3">
          <div className="flex rounded-xl bg-slate-100 dark:bg-slate-800 p-1 shrink-0">
            {['recipes', 'fashion', 'travel'].map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setQuickCategory(cat)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize transition-all ${
                  quickCategory === cat
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <input
            type="text"
            value={quickInput}
            onChange={(e) => setQuickInput(e.target.value)}
            placeholder={
              quickCategory === 'recipes'
                ? 'E.g., quick 20-minute chicken dinner, mild spice'
                : quickCategory === 'fashion'
                ? 'E.g., summer Mehndi event, pastel shades'
                : 'E.g., scenic 3-day family weekend in northern areas'
            }
            className="flex-1 px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all"
          />

          <button
            type="submit"
            disabled={quickGenerating}
            className="py-2 px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white font-medium text-xs sm:text-sm shadow-md shadow-emerald-600/20 disabled:opacity-50 transition-all flex items-center justify-center gap-2 shrink-0"
          >
            {quickGenerating ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Thinking...</span>
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" />
                <span>Generate</span>
              </>
            )}
          </button>
        </form>
      </div>

      {/* Two Column Grid: Recommended For You Today + Recent Recommendations */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Recommended Today */}
        <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
                <h3 className="font-bold text-sm text-slate-900 dark:text-white">
                  Recommended For You Today
                </h3>
              </div>
              <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950 px-2 py-0.5 rounded-full">
                Featured
              </span>
            </div>

            {recommendedToday ? (
              <div className="space-y-3">
                <h4 className="text-base font-bold text-slate-900 dark:text-white">
                  {recommendedToday.title}
                </h4>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed line-clamp-3">
                  {recommendedToday.description}
                </p>
                <div className="flex flex-wrap gap-2 pt-1">
                  {recommendedToday.diet && (
                    <span className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                      {recommendedToday.diet}
                    </span>
                  )}
                  {recommendedToday.prepTime && (
                    <span className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                      ⏱️ {recommendedToday.prepTime}
                    </span>
                  )}
                  {recommendedToday.region && (
                    <span className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                      📍 {recommendedToday.region}
                    </span>
                  )}
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-500 py-4">No daily recommendation yet.</p>
            )}
          </div>

          <div className="pt-4 mt-4 border-t border-slate-100 dark:border-slate-800">
            <Link
              to="/recipes"
              className="text-xs font-semibold text-emerald-600 hover:text-emerald-700 dark:text-emerald-400 flex items-center gap-1"
            >
              Explore all Pakistani recipes <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>

        {/* Recent Recommendations */}
        <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-bold text-sm text-slate-900 dark:text-white">
                Recent Recommendations
              </h3>
              <Link
                to="/history"
                className="text-xs font-medium text-emerald-600 hover:text-emerald-700 dark:text-emerald-400"
              >
                View all
              </Link>
            </div>

            {recentRecommendations.length > 0 ? (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {recentRecommendations.slice(0, 4).map((rec) => (
                  <div key={rec.id} className="py-2.5 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                        {rec.title || rec.recommendations?.[0]?.title || `${rec.category} recommendation`}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 capitalize">
                        {rec.category} • {new Date(rec.createdAt || rec.created_at).toLocaleDateString()}
                      </p>
                    </div>
                    <span className="shrink-0 text-[10px] font-medium px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 uppercase">
                      {rec.category}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="py-8 text-center text-xs text-slate-500">
                No recent recommendations yet. Try Quick Generate above!
              </div>
            )}
          </div>

          <div className="pt-4 mt-4 border-t border-slate-100 dark:border-slate-800">
            <Link
              to="/history"
              className="text-xs font-semibold text-emerald-600 hover:text-emerald-700 dark:text-emerald-400 flex items-center gap-1"
            >
              See complete history log <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
