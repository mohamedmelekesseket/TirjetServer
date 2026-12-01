/**
 * Whitelist allowed fields for mass assignment protection
 * Prevents privilege escalation and unauthorized field modification
 */

// Product update whitelist (for artisans and admins)
export const PRODUCT_UPDATE_WHITELIST = [
  'title',
  'description',
  'price',
  'category',
  'stock',
  'solde',
  'location',
  'material',
  'dimensions',
  'colors',
  'tags',
  'images',
  'subcategoryL2Slug',
  'subcategoryL2Name',
  'subcategoryL3Slug',
  'subcategoryL3Name',
  'subcategoryL4Slug',
  'subcategoryL4Name',
  'appendImages',
];

// Admin-only product fields
export const PRODUCT_ADMIN_WHITELIST = [
  ...PRODUCT_UPDATE_WHITELIST,
  'isApproved',
  'isSuspended',
  'isHome',
  'isReported',
];

// User update whitelist
export const USER_UPDATE_WHITELIST = [
  'name',
  'image',
];

// Artisan profile update whitelist
export const ARTISAN_PROFILE_WHITELIST = [
  'phone',
  'region',
  'city',
  'specialite',
  'description',
  'instagram',
  'facebook',
  'tiktok',
  'website',
  'experience',
  'languages',
  'tags',
  'profilePhoto',
  'images',
];

// Maison d'hote update whitelist
export const MAISON_WHITELIST = [
  'name',
  'description',
  'type',
  'governorate',
  'region',
  'address',
  'price',
  'capacity',
  'amenities',
  'images',
  'videoUrls',
  'tag',
];

// Culture Amazigh update whitelist
export const CULTURE_WHITELIST = [
  'title',
  'description',
  'type',
  'images',
  'videos',
  'videoUrls',
  'Auteur',
];

/**
 * Filter object to only include whitelisted keys
 * @param {object} obj - Input object
 * @param {string[]} whitelist - Allowed keys
 * @returns {object} Filtered object
 */
export function filterByWhitelist(obj, whitelist) {
  if (!obj || typeof obj !== 'object') return {};
  
  return Object.keys(obj)
    .filter(key => whitelist.includes(key))
    .reduce((acc, key) => {
      acc[key] = obj[key];
      return acc;
    }, {});
}

/**
 * Check if object contains any forbidden keys
 * @param {object} obj - Input object
 * @param {string[]} whitelist - Allowed keys
 * @returns {boolean} True if forbidden keys are present
 */
export function hasForbiddenKeys(obj, whitelist) {
  if (!obj || typeof obj !== 'object') return false;
  
  return Object.keys(obj).some(key => !whitelist.includes(key));
}
