import React, { useMemo, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { Clock, Edit2, Flame, Plus, Search, Trash2, X } from 'lucide-react';
import { useFirebase } from '../../context/FirebaseContext';
import { useToast } from '../../context/ToastContext';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { deleteMenuImageByUrl } from '../../lib/menuImageStorage';
import {
  formatRupees,
  formatSpiceLabel,
  getSafeImageUrl,
  LIMITS,
  sanitizeText,
} from '../../lib/validation';
import type { MenuItem, SpiceLevel } from '../../types';
import { VegMark } from '../VegMark';
import { MenuImageUpload } from './MenuImageUpload';

interface ItemFormState {
  name: string;
  category: string;
  price: string;
  description: string;
  isVeg: boolean;
  available: boolean;
  imageUrl: string;
  spiceLevel: SpiceLevel;
  bestseller: boolean;
  prepMins: string;
  allergens: string;
}

const EMPTY_FORM: ItemFormState = {
  name: '',
  category: 'Mains',
  price: '',
  description: '',
  isVeg: true,
  available: true,
  imageUrl: '',
  spiceLevel: 'medium',
  bestseller: false,
  prepMins: '15',
  allergens: '',
};

export function MenuManager() {
  const { menu, menuLoading } = useFirebase();
  const { showToast } = useToast();

  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<MenuItem | null>(null);
  const [draftItemId, setDraftItemId] = useState('');
  const [initialImageUrl, setInitialImageUrl] = useState('');
  const [sessionUploadedUrls, setSessionUploadedUrls] = useState<string[]>([]);
  const [imageUploading, setImageUploading] = useState(false);
  const [form, setForm] = useState<ItemFormState>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const filteredMenu = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return menu;
    return menu.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        m.category.toLowerCase().includes(q) ||
        m.description.toLowerCase().includes(q)
    );
  }, [menu, search]);

  const openAddModal = () => {
    const newId = doc(collection(db, 'menu')).id;
    setEditingItem(null);
    setDraftItemId(newId);
    setInitialImageUrl('');
    setSessionUploadedUrls([]);
    setImageUploading(false);
    setForm(EMPTY_FORM);
    setModalOpen(true);
  };

  const openEditModal = (item: MenuItem) => {
    setEditingItem(item);
    setDraftItemId(item.id);
    setInitialImageUrl(item.imageUrl);
    setSessionUploadedUrls([]);
    setImageUploading(false);
    setForm({
      name: item.name,
      category: item.category,
      price: String(item.price),
      description: item.description,
      isVeg: item.isVeg,
      available: item.available,
      imageUrl: item.imageUrl,
      spiceLevel: item.spiceLevel,
      bestseller: item.bestseller,
      prepMins: item.prepMins > 0 ? String(item.prepMins) : '',
      allergens: item.allergens,
    });
    setModalOpen(true);
  };

  const handleCloseModal = () => {
    if (saving || imageUploading) return;
    // Remove any uncommitted Storage uploads if the owner cancels without saving
    for (const uploadedUrl of sessionUploadedUrls) {
      void deleteMenuImageByUrl(uploadedUrl);
    }
    setSessionUploadedUrls([]);
    setModalOpen(false);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (imageUploading) {
      showToast('Please wait for the image upload to complete.', 'info');
      return;
    }

    const cleanName = sanitizeText(form.name, LIMITS.MENU_NAME_MAX);
    const cleanCategory = sanitizeText(form.category, LIMITS.MENU_CATEGORY_MAX);
    const cleanDesc = sanitizeText(form.description, LIMITS.MENU_DESC_MAX);
    const cleanAllergens = sanitizeText(form.allergens, LIMITS.ALLERGENS_MAX);
    const parsedPrice = Number(form.price);
    const parsedPrep = form.prepMins.trim() ? Math.round(Number(form.prepMins)) : 0;
    const cleanImg = form.imageUrl.trim().slice(0, LIMITS.IMAGE_URL_MAX);

    if (!cleanName || !cleanCategory) {
      showToast('Name and category are required.', 'error');
      return;
    }
    if (!Number.isFinite(parsedPrice) || parsedPrice <= 0 || parsedPrice > LIMITS.MENU_PRICE_MAX) {
      showToast(`Price must be between ₹1 and ₹${LIMITS.MENU_PRICE_MAX}.`, 'error');
      return;
    }
    if (!Number.isFinite(parsedPrep) || parsedPrep < 0 || parsedPrep > 180) {
      showToast('Prep time must be between 0 and 180 minutes.', 'error');
      return;
    }
    if (cleanImg && !getSafeImageUrl(cleanImg)) {
      showToast('Uploaded image URL is invalid. Please re-upload the image.', 'error');
      return;
    }

    const payload = {
      name: cleanName,
      category: cleanCategory,
      price: Math.round(parsedPrice * 100) / 100,
      description: cleanDesc,
      isVeg: form.isVeg,
      available: form.available,
      imageUrl: cleanImg,
      spiceLevel: form.spiceLevel,
      bestseller: form.bestseller,
      prepMins: parsedPrep,
      allergens: cleanAllergens,
    };

    setSaving(true);
    try {
      if (editingItem) {
        await updateDoc(doc(db, 'menu', editingItem.id), payload);
        showToast('Menu item updated.', 'success');
      } else {
        await setDoc(doc(db, 'menu', draftItemId), payload);
        showToast('Menu item added.', 'success');
      }

      // Safely clean up the previous Storage image if replaced or removed
      if (initialImageUrl && initialImageUrl !== cleanImg) {
        void deleteMenuImageByUrl(initialImageUrl);
      }
      // Clean up any intermediate uncommitted uploads superseded before save
      for (const uploadedUrl of sessionUploadedUrls) {
        if (uploadedUrl !== cleanImg) {
          void deleteMenuImageByUrl(uploadedUrl);
        }
      }
      setSessionUploadedUrls([]);
      setModalOpen(false);
    } catch (err) {
      try {
        handleFirestoreError(
          err,
          editingItem ? OperationType.UPDATE : OperationType.CREATE,
          editingItem ? `menu/${editingItem.id}` : `menu/${draftItemId}`
        );
      } catch {
        showToast('Failed to save menu item.', 'error');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleToggleAvailable = async (item: MenuItem) => {
    try {
      await updateDoc(doc(db, 'menu', item.id), { available: !item.available });
      showToast(
        !item.available ? `${item.name} marked available.` : `${item.name} marked sold out.`,
        'info'
      );
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.UPDATE, `menu/${item.id}`);
      } catch {
        showToast('Failed to update availability.', 'error');
      }
    }
  };

  const handleDelete = async (item: MenuItem) => {
    setDeletingId(item.id);
    try {
      await deleteDoc(doc(db, 'menu', item.id));
      if (item.imageUrl) {
        void deleteMenuImageByUrl(item.imageUrl);
      }
      showToast(`${item.name} deleted.`, 'info');
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.DELETE, `menu/${item.id}`);
      } catch {
        showToast('Failed to delete menu item.', 'error');
      }
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter menu items..."
            className="w-full min-h-[42px] pl-10 pr-4 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
          />
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={openAddModal}
            className="min-h-[42px] px-4 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Add Dish
          </button>
        </div>
      </div>

      {menuLoading ? (
        <div className="space-y-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <div
              key={i}
              className="h-16 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 animate-pulse"
            />
          ))}
        </div>
      ) : filteredMenu.length === 0 ? (
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-10 text-center space-y-3">
          <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
            {menu.length === 0 ? 'Your menu is empty' : 'No dishes match your search'}
          </p>
          {menu.length === 0 && (
            <>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Add your dishes, prices, and photos to publish them to guests.
              </p>
              <button
                type="button"
                onClick={openAddModal}
                className="min-h-[42px] px-4 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" />
                Add First Dish
              </button>
            </>
          )}
        </div>
      ) : (
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl overflow-hidden">
          <div className="divide-y divide-zinc-200 dark:divide-zinc-800">
            {filteredMenu.map((item) => {
              const spice = formatSpiceLabel(item.spiceLevel);
              return (
                <div
                  key={item.id}
                  className={`p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                    !item.available ? 'bg-zinc-50/80 dark:bg-zinc-950/40' : ''
                  }`}
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <VegMark isVeg={item.isVeg} />
                      <span className="font-semibold text-sm text-zinc-900 dark:text-zinc-100 truncate">
                        {item.name}
                      </span>
                      {item.bestseller && (
                        <span className="text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                          · Bestseller
                        </span>
                      )}
                      <span className="text-xs text-zinc-500 dark:text-zinc-400">
                        · {item.category}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                      <span className="font-mono tabular-nums font-semibold text-zinc-800 dark:text-zinc-200">
                        {formatRupees(item.price)}
                      </span>
                      {spice && (
                        <span className="inline-flex items-center gap-1">
                          · <Flame className="w-3 h-3 text-amber-500" /> {spice}
                        </span>
                      )}
                      {item.prepMins > 0 && (
                        <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                          · <Clock className="w-3 h-3" /> {item.prepMins}m
                        </span>
                      )}
                      {item.description && (
                        <span className="truncate max-w-md">· {item.description}</span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleToggleAvailable(item)}
                      className={`min-h-[38px] px-3 rounded-xl border text-xs font-medium transition-colors whitespace-nowrap ${
                        item.available
                          ? 'border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                          : 'border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300'
                      }`}
                    >
                      {item.available ? 'Available' : 'Sold out'}
                    </button>

                    <button
                      type="button"
                      onClick={() => openEditModal(item)}
                      aria-label={`Edit ${item.name}`}
                      className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-xl border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-600 dark:text-zinc-300"
                    >
                      <Edit2 className="w-4 h-4" />
                    </button>

                    <button
                      type="button"
                      disabled={deletingId === item.id}
                      onClick={() => handleDelete(item)}
                      aria-label={`Delete ${item.name}`}
                      className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-xl border border-zinc-200 dark:border-zinc-700 hover:bg-red-50 dark:hover:bg-red-950/30 text-zinc-500 hover:text-red-600 dark:hover:text-red-400"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-sm"
            onClick={handleCloseModal}
          />
          <form
            onSubmit={handleSave}
            className="relative z-10 w-full max-w-lg max-h-[90vh] overflow-y-auto bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold">
                {editingItem ? 'Edit Dish' : 'Add Dish'}
              </h3>
              <button
                type="button"
                disabled={saving || imageUploading}
                onClick={handleCloseModal}
                className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-xl hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-40"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2 space-y-1">
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Dish Name
                </label>
                <input
                  type="text"
                  required
                  maxLength={LIMITS.MENU_NAME_MAX}
                  value={form.name}
                  onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                  placeholder="e.g. Paneer Butter Masala"
                  className="w-full min-h-[42px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-sm"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Category
                </label>
                <input
                  type="text"
                  required
                  maxLength={LIMITS.MENU_CATEGORY_MAX}
                  value={form.category}
                  onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
                  placeholder="Starters / Mains / Breads"
                  className="w-full min-h-[42px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-sm"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Price (₹)
                </label>
                <input
                  type="number"
                  required
                  min={1}
                  max={LIMITS.MENU_PRICE_MAX}
                  step="1"
                  value={form.price}
                  onChange={(e) => setForm((f) => ({ ...f, price: e.target.value }))}
                  placeholder="280"
                  className="w-full min-h-[42px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-sm font-mono"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Spice Level
                </label>
                <select
                  value={form.spiceLevel}
                  onChange={(e) => setForm((f) => ({ ...f, spiceLevel: e.target.value as SpiceLevel }))}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-sm"
                >
                  <option value="">None (Drinks / Sweets)</option>
                  <option value="mild">Mild</option>
                  <option value="medium">Medium</option>
                  <option value="hot">Spicy</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Prep Time (mins)
                </label>
                <input
                  type="number"
                  min={0}
                  max={180}
                  value={form.prepMins}
                  onChange={(e) => setForm((f) => ({ ...f, prepMins: e.target.value }))}
                  placeholder="15"
                  className="w-full min-h-[42px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-sm font-mono"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Description (optional)
              </label>
              <textarea
                rows={2}
                maxLength={LIMITS.MENU_DESC_MAX}
                value={form.description}
                onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                placeholder="Short description of ingredients or cooking style"
                className="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-sm"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Ingredients / Allergens (optional)
              </label>
              <input
                type="text"
                maxLength={LIMITS.ALLERGENS_MAX}
                value={form.allergens}
                onChange={(e) => setForm((f) => ({ ...f, allergens: e.target.value }))}
                placeholder="e.g. Dairy, Cashews, Gluten"
                className="w-full min-h-[42px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-sm"
              />
            </div>

            <MenuImageUpload
              itemId={draftItemId}
              value={form.imageUrl}
              disabled={saving}
              onChange={(nextUrl) => setForm((f) => ({ ...f, imageUrl: nextUrl }))}
              onUploadedNewUrl={(url) =>
                setSessionUploadedUrls((prev) => (prev.includes(url) ? prev : [...prev, url]))
              }
              onUploadingChange={setImageUploading}
            />

            <div className="flex flex-wrap items-center gap-5 pt-1">
              <label className="inline-flex items-center gap-2 text-sm cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.isVeg}
                  onChange={(e) => setForm((f) => ({ ...f, isVeg: e.target.checked }))}
                  className="w-4 h-4 accent-emerald-600"
                />
                <span>Vegetarian</span>
              </label>

              <label className="inline-flex items-center gap-2 text-sm cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.bestseller}
                  onChange={(e) => setForm((f) => ({ ...f, bestseller: e.target.checked }))}
                  className="w-4 h-4 accent-amber-600"
                />
                <span>Bestseller</span>
              </label>

              <label className="inline-flex items-center gap-2 text-sm cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.available}
                  onChange={(e) => setForm((f) => ({ ...f, available: e.target.checked }))}
                  className="w-4 h-4 accent-amber-600"
                />
                <span>Available</span>
              </label>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={saving || imageUploading}
                onClick={handleCloseModal}
                className="min-h-[42px] px-4 rounded-xl border border-zinc-200 dark:border-zinc-700 text-sm font-medium disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving || imageUploading}
                className="min-h-[42px] px-5 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-60 text-white text-sm font-semibold"
              >
                {imageUploading
                  ? 'Uploading image...'
                  : saving
                  ? 'Saving...'
                  : editingItem
                  ? 'Save Changes'
                  : 'Create Dish'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
