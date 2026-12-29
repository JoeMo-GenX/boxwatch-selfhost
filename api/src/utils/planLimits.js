const PLAN_LIMITS = {
    hobby: {
        servers: 5,
        dashboards: 0,
        endpoints: 1,
        status_pages: 0,
        interval: 60 * 60 * 1000 // 60 minutes
    },
    pro: {
        servers: 25,
        dashboards: 3,
        endpoints: 10,
        status_pages: 3,
        interval: 5 * 60 * 1000 // 5 minutes
    },
    team: {
        servers: 100,
        dashboards: 6,
        endpoints: 25,
        status_pages: 10,
        interval: 5 * 60 * 1000 // 5 minutes
    },
    scale: {
        servers: 999999,
        dashboards: 25,
        endpoints: Infinity,
        status_pages: Infinity,
        interval: 1 * 60 * 1000 // 1 minute
    }
};

function getPlanLimits(plan) {
    return PLAN_LIMITS[plan] || PLAN_LIMITS.hobby;
}

function canAddResource(plan, resourceType, currentCount) {
    const limits = getPlanLimits(plan);
    return currentCount < limits[resourceType];
}

function getMetricsInterval(plan) {
    const limits = getPlanLimits(plan);
    return limits.interval;
}

const CRON_CHECK_LIMITS = {
    hobby: 20,
    pro: 100,
    team: null,     // unlimited
    scale: null,    // unlimited
};

function getCronCheckLimit(plan) {
    if (Object.prototype.hasOwnProperty.call(CRON_CHECK_LIMITS, plan)) {
        return CRON_CHECK_LIMITS[plan];
    }
    return CRON_CHECK_LIMITS.hobby;
}


const PROCESS_LIMITS = {
    hobby: 10,
    pro: 50,
    team: 100,
    scale: null,    // unlimited
};

function getProcessLimit(plan) {
    if (Object.prototype.hasOwnProperty.call(PROCESS_LIMITS, plan)) {
        return PROCESS_LIMITS[plan];
    }
    return PROCESS_LIMITS.hobby;
}

const UPTIME_CHECK_LIMITS = {
    hobby: 20,
    pro: 100,
    team: null,    // unlimited
    scale: null,
};

function getUptimeCheckLimit(plan) {
    if (Object.prototype.hasOwnProperty.call(UPTIME_CHECK_LIMITS, plan)) {
        return UPTIME_CHECK_LIMITS[plan];
    }
    return UPTIME_CHECK_LIMITS.hobby;
}
module.exports = {
    PLAN_LIMITS,
    getPlanLimits,
    canAddResource,
    getMetricsInterval,
    getCronCheckLimit,
    getProcessLimit,
    getUptimeCheckLimit
};
