const db = require('../config/database');

/**
 * Calculate disk full projection using linear regression.
 * Returns { days_until_full, slope_per_day, current_disk, data_quality }
 */
async function getDiskProjection(serverId) {
    const [dataPoints] = await db.query(
        `SELECT UNIX_TIMESTAMP(timestamp) as ts, disk
         FROM metrics
         WHERE server_id = ? AND disk IS NOT NULL
         AND timestamp > DATE_SUB(NOW(), INTERVAL 7 DAY)
         ORDER BY timestamp ASC`,
        [serverId]
    );

    if (dataPoints.length < 2) {
        return {
            days_until_full: null,
            slope_per_day: 0,
            current_disk: dataPoints.length > 0 ? parseFloat(dataPoints[dataPoints.length - 1].disk) : null,
            data_quality: 'insufficient'
        };
    }

    const currentDisk = parseFloat(dataPoints[dataPoints.length - 1].disk);

    const firstTs = dataPoints[0].ts;
    const lastTs = dataPoints[dataPoints.length - 1].ts;
    const hoursOfData = (lastTs - firstTs) / 3600;
    const dataQuality = hoursOfData >= 168 ? 'good' : (hoursOfData >= 24 ? 'limited' : 'insufficient');

    if (dataQuality === 'insufficient') {
        return { days_until_full: null, slope_per_day: 0, current_disk: currentDisk, data_quality: dataQuality };
    }

    // Linear regression: y = mx + b
    const n = dataPoints.length;
    let sumX = 0, sumY = 0, sumXY = 0, sumX2 = 0;

    for (const point of dataPoints) {
        const x = point.ts;
        const y = parseFloat(point.disk);
        sumX += x;
        sumY += y;
        sumXY += x * y;
        sumX2 += x * x;
    }

    const slope = (n * sumXY - sumX * sumY) / (n * sumX2 - sumX * sumX);
    const slopePerDay = slope * 86400;

    if (slopePerDay <= 0) {
        return { days_until_full: null, slope_per_day: Math.round(slopePerDay * 100) / 100, current_disk: currentDisk, data_quality: dataQuality };
    }

    const daysUntilFull = (100 - currentDisk) / slopePerDay;

    return {
        days_until_full: Math.round(daysUntilFull * 10) / 10,
        slope_per_day: Math.round(slopePerDay * 100) / 100,
        current_disk: currentDisk,
        data_quality: dataQuality
    };
}

module.exports = { getDiskProjection };
