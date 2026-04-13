// ========= enhanced-location.js =========

class EnhancedLocationService {
    constructor() {
        this.bestPosition = null;
        this.positions = []; // نجمع عدة قراءات ونعمل متوسط
        this.watchId = null;
    }

    /**
     * تقنية: Multiple readings + weighted average
     * بناخد كذا قراءة ونحسب المتوسط المرجح بالدقة
     */
    getHighAccuracyPosition(options = {}) {
        const {
            targetAccuracy = 20,     // الدقة المطلوبة بالمتر
            maxWait = 30000,         // أقصى وقت انتظار
            minReadings = 3,         // أقل عدد قراءات
            onProgress = null        // callback للتحديث
        } = options;

        return new Promise((resolve, reject) => {
            if (!navigator.geolocation) {
                reject(new Error('Geolocation not supported'));
                return;
            }

            const startTime = Date.now();
            this.positions = [];

            this.watchId = navigator.geolocation.watchPosition(
                (pos) => {
                    const reading = {
                        lat: pos.coords.latitude,
                        lng: pos.coords.longitude,
                        accuracy: pos.coords.accuracy,
                        altitude: pos.coords.altitude,
                        altitudeAccuracy: pos.coords.altitudeAccuracy,
                        heading: pos.coords.heading,
                        speed: pos.coords.speed,
                        timestamp: pos.timestamp
                    };

                    this.positions.push(reading);

                    // ====== فلترة القراءات السيئة ======
                    this.filterOutliers();

                    // ====== حساب الموقع الأفضل ======
                    const best = this.calculateWeightedPosition();

                    if (onProgress) {
                        onProgress({
                            current: best,
                            readingsCount: this.positions.length,
                            elapsed: Date.now() - startTime
                        });
                    }

                    // ====== شروط القبول ======
                    const elapsed = Date.now() - startTime;
                    const goodEnough = best.accuracy <= targetAccuracy
                                       && this.positions.length >= minReadings;
                    const timeUp = elapsed >= maxWait
                                   && this.positions.length >= minReadings;

                    if (goodEnough || timeUp) {
                        this.stopWatch();
                        resolve(best);
                    }
                },
                (error) => {
                    this.stopWatch();
                    // لو عندنا قراءات سابقة، نستخدمها
                    if (this.positions.length > 0) {
                        resolve(this.calculateWeightedPosition());
                    } else {
                        reject(error);
                    }
                },
                {
                    enableHighAccuracy: true,
                    timeout: 15000,
                    maximumAge: 0
                }
            );

            // Safety timeout
            setTimeout(() => {
                if (this.watchId !== null) {
                    this.stopWatch();
                    if (this.positions.length > 0) {
                        resolve(this.calculateWeightedPosition());
                    } else {
                        reject(new Error('Timeout: no position received'));
                    }
                }
            }, maxWait + 5000);
        });
    }

    /**
     * المتوسط المرجح - القراءات الأدق ليها وزن أكبر
     */
    calculateWeightedPosition() {
        if (this.positions.length === 0) return null;
        if (this.positions.length === 1) return this.positions[0];

        let totalWeight = 0;
        let weightedLat = 0;
        let weightedLng = 0;
        let bestAccuracy = Infinity;

        // آخر 10 قراءات بس (الأحدث)
        const recent = this.positions.slice(-10);

        for (const pos of recent) {
            // الوزن = 1 / (الدقة تربيع) → الأدق = وزن أعلى
            const weight = 1 / (pos.accuracy * pos.accuracy);
            weightedLat += pos.lat * weight;
            weightedLng += pos.lng * weight;
            totalWeight += weight;
            bestAccuracy = Math.min(bestAccuracy, pos.accuracy);
        }

        return {
            lat: weightedLat / totalWeight,
            lng: weightedLng / totalWeight,
            accuracy: bestAccuracy,
            readingsUsed: recent.length,
            method: 'weighted-average'
        };
    }

    /**
     * حذف القراءات الشاذة (اللي بعيدة جداً عن الباقي)
     */
    filterOutliers() {
        if (this.positions.length < 3) return;

        // حساب المتوسط البسيط
        const avgLat = this.positions.reduce((s, p) => s + p.lat, 0)
                        / this.positions.length;
        const avgLng = this.positions.reduce((s, p) => s + p.lng, 0)
                        / this.positions.length;

        // حذف أي قراءة بعيدة أكتر من 500 متر عن المتوسط
        this.positions = this.positions.filter(p => {
            const dist = this.haversine(p.lat, p.lng, avgLat, avgLng);
            return dist < 500;
        });
    }

    /**
     * حساب المسافة بين نقطتين (بالمتر)
     */
    haversine(lat1, lng1, lat2, lng2) {
        const R = 6371000;
        const dLat = (lat2 - lat1) * Math.PI / 180;
        const dLng = (lng2 - lng1) * Math.PI / 180;
        const a = Math.sin(dLat/2) * Math.sin(dLat/2)
                + Math.cos(lat1 * Math.PI/180) * Math.cos(lat2 * Math.PI/180)
                * Math.sin(dLng/2) * Math.sin(dLng/2);
        return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
    }

    stopWatch() {
        if (this.watchId !== null) {
            navigator.geolocation.clearWatch(this.watchId);
            this.watchId = null;
        }
    }
}
