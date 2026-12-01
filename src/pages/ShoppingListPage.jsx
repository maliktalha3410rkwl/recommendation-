import React, { useState, useEffect } from 'react';
import { ShoppingBag, Plus, Trash2, Check, Loader2 } from 'lucide-react';
import { apiRequest } from '../services/apiClient';
import { useToast } from '../context/ToastContext';

export default function ShoppingListPage() {
  const [items, setItems] = useState([]);
  const [newItemName, setNewItemName] = useState('');
  const [loading, setLoading] = useState(true);
  const { success, error } = useToast();

  const loadList = async () => {
    try {
      const data = await apiRequest('/api/shopping-list');
      setItems(Array.isArray(data) ? data : data?.items || []);
    } catch (err) {
      error(err.message || 'Could not load shopping list.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadList();
  }, []);

  const handleAddItem = async (e) => {
    e.preventDefault();
    if (!newItemName.trim()) return;

    try {
      const res = await apiRequest('/api/shopping-list', {
        method: 'POST',
        body: JSON.stringify({
          recipeTitle: 'Manual',
          items: [{ name: newItemName.trim(), quantity: '' }],
        }),
      });
      setItems(Array.isArray(res) ? res : res?.items || []);
      setNewItemName('');
      success('Item added to shopping list!');
    } catch (err) {
      error(err.message || 'Failed to add item.');
    }
  };

  const handleToggle = async (item) => {
    const newChecked = !item.checked;
    try {
      const res = await apiRequest(`/api/shopping-list/${item.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ checked: newChecked }),
      });
      if (Array.isArray(res?.items)) {
        setItems(res.items);
      } else {
        setItems((prev) =>
          prev.map((i) => (i.id === item.id ? { ...i, checked: newChecked ? 1 : 0 } : i))
        );
      }
    } catch (err) {
      error(err.message || 'Could not update item.');
    }
  };

  const handleDelete = async (id) => {
    try {
      const res = await apiRequest(`/api/shopping-list/${id}`, { method: 'DELETE' });
      if (Array.isArray(res?.items)) {
        setItems(res.items);
      } else {
        setItems((prev) => prev.filter((i) => i.id !== id));
      }
    } catch (err) {
      error(err.message || 'Failed to delete item.');
    }
  };

  const handleClearCompleted = async () => {
    try {
      const res = await apiRequest('/api/shopping-list', { method: 'DELETE' });
      if (Array.isArray(res?.items)) {
        setItems(res.items);
      } else {
        setItems((prev) => prev.filter((i) => !i.checked));
      }
      success('Cleared completed items!');
    } catch (err) {
      error(err.message || 'Failed to clear completed items.');
    }
  };

  const safeItems = Array.isArray(items) ? items : [];
  const completedCount = safeItems.filter((i) => i.checked).length;

  return (
    <div className="space-y-6 pb-12 max-w-3xl">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-extrabold text-slate-900 dark:text-white flex items-center gap-2.5">
            <ShoppingBag className="w-6 h-6 text-emerald-600" />
            Recipe Shopping List
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            Ingredients added directly from Pakistani recipe cards.
          </p>
        </div>

        {completedCount > 0 && (
          <button
            onClick={handleClearCompleted}
            className="py-1.5 px-3 rounded-xl border border-rose-200 dark:border-rose-900 text-rose-600 dark:text-rose-400 text-xs font-semibold hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors self-start sm:self-auto"
          >
            Clear {completedCount} completed
          </button>
        )}
      </div>

      {/* Add Custom Item */}
      <form onSubmit={handleAddItem} className="flex gap-2">
        <input
          type="text"
          value={newItemName}
          onChange={(e) => setNewItemName(e.target.value)}
          placeholder="Add pantry item (e.g., 1 kg basmati rice, cardamom)..."
          className="flex-1 px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
        />
        <button
          type="submit"
          className="py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-medium text-xs sm:text-sm flex items-center gap-1.5 shrink-0 transition-colors"
        >
          <Plus className="w-4 h-4" /> Add
        </button>
      </form>

      {/* Items List */}
      {loading ? (
        <div className="py-16 flex flex-col items-center justify-center">
          <Loader2 className="w-8 h-8 text-emerald-600 animate-spin mb-3" />
          <p className="text-sm font-medium text-slate-500">Loading shopping list...</p>
        </div>
      ) : safeItems.length > 0 ? (
        <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
          {safeItems.map((item) => (
            <div
              key={item.id}
              className={`p-4 flex items-center justify-between gap-3 transition-colors ${
                item.checked ? 'bg-slate-50/60 dark:bg-slate-800/20' : ''
              }`}
            >
              <div
                onClick={() => handleToggle(item)}
                className="flex items-center gap-3 cursor-pointer flex-1 min-w-0 select-none"
              >
                <div
                  className={`w-5 h-5 rounded-md border flex items-center justify-center transition-colors shrink-0 ${
                    item.checked
                      ? 'bg-emerald-600 border-emerald-600 text-white'
                      : 'border-slate-300 dark:border-slate-600 hover:border-emerald-500'
                  }`}
                >
                  {item.checked ? <Check className="w-3.5 h-3.5" /> : null}
                </div>
                <div className="min-w-0">
                  <p
                    className={`text-xs sm:text-sm font-medium truncate ${
                      item.checked
                        ? 'line-through text-slate-400 dark:text-slate-500'
                        : 'text-slate-800 dark:text-slate-200'
                    }`}
                  >
                    {item.quantity ? `${item.quantity} ` : ''}{item.itemName || item.item_name}
                  </p>
                  {(item.recipeTitle || item.recipe_title) && (
                    <span className="text-[11px] text-emerald-600 dark:text-emerald-400 truncate block">
                      From: {item.recipeTitle || item.recipe_title}
                    </span>
                  )}
                </div>
              </div>

              <button
                onClick={() => handleDelete(item.id)}
                className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
                title="Delete item"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
      ) : (
        <div className="p-12 text-center rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800">
          <ShoppingBag className="w-10 h-10 text-slate-400 mx-auto mb-3" />
          <h3 className="font-bold text-sm text-slate-900 dark:text-white">Shopping list empty</h3>
          <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
            Browse recipes and click the &ldquo;+&rdquo; button next to any ingredient to automatically add it to this list.
          </p>
        </div>
      )}
    </div>
  );
}
