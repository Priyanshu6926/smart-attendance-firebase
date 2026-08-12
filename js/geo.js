// ============================================================
// js/geo.js  –  Geolocation-Based Attendance Verification
// ============================================================

// Default campus coordinates (can be overridden or configured in admin panel)
// Example: College Campus center
export const CAMPUS_CONFIG = {
  latitude: 28.6139,    // Default center latitude
  longitude: 77.2090,   // Default center longitude
  radiusMeters: 500     // 500m campus radius
};

/**
 * Calculates distance between two coordinates in meters using the Haversine formula.
 * @param {number} lat1
 * @param {number} lon1
 * @param {number} lat2
 * @param {number} lon2
 * @returns {number} Distance in meters
 */
export function getHaversineDistance(lat1, lon1, lat2, lon2) {
  const R = 6371e3; // Earth radius in meters
  const φ1 = (lat1 * Math.PI) / 180;
  const φ2 = (lat2 * Math.PI) / 180;
  const Δφ = ((lat2 - lat1) * Math.PI) / 180;
  const Δλ = ((lon2 - lon1) * Math.PI) / 180;

  const a =
    Math.sin(Δφ / 2) * Math.sin(Δφ / 2) +
    Math.cos(φ1) * Math.cos(φ2) * Math.sin(Δλ / 2) * Math.sin(Δλ / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return Math.round(R * c);
}

/**
 * Requests browser geolocation position.
 * @returns {Promise<{latitude: number, longitude: number, accuracy: number}>}
 */
export function getCurrentPosition() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('Geolocation is not supported by your browser.'));
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          accuracy: pos.coords.accuracy
        });
      },
      (err) => {
        let msg = 'Failed to get location.';
        if (err.code === err.PERMISSION_DENIED) msg = 'Location permission denied. Please allow location access to mark attendance.';
        else if (err.code === err.POSITION_UNAVAILABLE) msg = 'Location information unavailable.';
        else if (err.code === err.TIMEOUT) msg = 'Location request timed out.';
        reject(new Error(msg));
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  });
}

/**
 * Verifies if user is within the required campus radius.
 * @param {object} campusLocation - { latitude, longitude, radiusMeters }
 * @returns {Promise<{isWithinCampus: boolean, distanceMeters: number, location: object}>}
 */
export async function verifyCampusLocation(campusLocation = CAMPUS_CONFIG) {
  const pos = await getCurrentPosition();
  const dist = getHaversineDistance(
    pos.latitude,
    pos.longitude,
    campusLocation.latitude,
    campusLocation.longitude
  );

  const isWithin = dist <= campusLocation.radiusMeters;

  return {
    isWithinCampus: isWithin,
    distanceMeters: dist,
    location: pos
  };
}
