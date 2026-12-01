/**
 * Sanitize user input for MongoDB $regex queries
 * Prevents regex injection attacks and DoS via complex patterns
 */

const MAX_SEARCH_LENGTH = 100;

/**
 * Escape special regex characters in a string
 * @param {string} str - Input string to escape
 * @returns {string} Escaped string safe for regex
 */
export function escapeRegex(str) {
  if (typeof str !== 'string') return '';
  
  // Limit input length to prevent DoS
  if (str.length > MAX_SEARCH_LENGTH) {
    str = str.substring(0, MAX_SEARCH_LENGTH);
  }
  
  // Escape special regex characters: . * + ? ^ $ { } ( ) | [ ] \
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Create a safe regex filter object
 * @param {string} field - Field name to search
 * @param {string} searchTerm - Search term from user input
 * @param {object} options - Additional options
 * @returns {object} MongoDB filter object
 */
export function createSafeRegexFilter(field, searchTerm, options = {}) {
  if (!searchTerm || typeof searchTerm !== 'string') {
    return {};
  }
  
  const escaped = escapeRegex(searchTerm.trim());
  
  if (!escaped) {
    return {};
  }
  
  return {
    [field]: {
      $regex: escaped,
      $options: options.caseInsensitive ? 'i' : ''
    }
  };
}

/**
 * Create a safe $or filter for multiple fields
 * @param {string[]} fields - Array of field names to search
 * @param {string} searchTerm - Search term from user input
 * @param {object} options - Additional options
 * @returns {object} MongoDB $or filter object
 */
export function createSafeOrRegexFilter(fields, searchTerm, options = {}) {
  if (!searchTerm || typeof searchTerm !== 'string' || !fields.length) {
    return {};
  }
  
  const escaped = escapeRegex(searchTerm.trim());
  
  if (!escaped) {
    return {};
  }
  
  const regexObj = {
    $regex: escaped,
    $options: options.caseInsensitive ? 'i' : ''
  };
  
  return {
    $or: fields.map(field => ({ [field]: regexObj }))
  };
}
