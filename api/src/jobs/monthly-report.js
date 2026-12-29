const db = require('../config/database');
const { sendEmail } = require('../utils/email');
// Escape user/agent-controlled values before interpolating into HTML email
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Generate monthly report for a single user
async function generateUserReport(userId) {
    try {
        // Get user info
        const [users] = await db.query(
            'SELECT id, email, plan, monthly_report FROM users WHERE id = ? AND monthly_report = TRUE',
            [userId]
        );
        
        if (users.length === 0) {
            return { success: false, reason: 'User not found or reports disabled' };
        }
        
        const user = users[0];
        
        // Get all user's servers (include created_at for accurate uptime calculation)
        const [servers] = await db.query(
            'SELECT id, name, hostname, created_at FROM servers WHERE user_id = ? AND active = TRUE',
            [userId]
        );
        
        if (servers.length === 0) {
            return { success: false, reason: 'No active servers' };
        }
        
        // Calculate date range (last 30 days)
        const endDate = new Date();
        const startDate = new Date();
        startDate.setDate(startDate.getDate() - 30);
        
        // Get previous period for trend comparison
        const prevEndDate = new Date(startDate);
        const prevStartDate = new Date(startDate);
        prevStartDate.setDate(prevStartDate.getDate() - 30);
        
        // Aggregate stats for each server
        const serverStats = [];
        let totalUptimePercentage = 0;
        let totalAlerts = 0;
        
        for (const server of servers) {
            // Get metrics for current period
            const [currentMetrics] = await db.query(
                `SELECT 
                    COUNT(*) as data_points,
                    AVG(cpu) as avg_cpu,
                    AVG(memory) as avg_memory,
                    AVG(disk) as avg_disk,
                    MAX(cpu) as peak_cpu,
                    MAX(memory) as peak_memory,
                    MAX(disk) as peak_disk
                FROM metrics 
                WHERE server_id = ? AND timestamp >= ? AND timestamp <= ?`,
                [server.id, startDate, endDate]
            );
            
            // Get previous period metrics for trends
            const [prevMetrics] = await db.query(
                `SELECT 
                    AVG(cpu) as avg_cpu,
                    AVG(memory) as avg_memory,
                    AVG(disk) as avg_disk
                FROM metrics 
                WHERE server_id = ? AND timestamp >= ? AND timestamp <= ?`,
                [server.id, prevStartDate, prevEndDate]
            );
            
            // Get peak metric timestamps
            const [cpuPeak] = await db.query(
                `SELECT timestamp, cpu FROM metrics 
                WHERE server_id = ? AND timestamp >= ? AND timestamp <= ?
                ORDER BY cpu DESC LIMIT 1`,
                [server.id, startDate, endDate]
            );
            
            const [memPeak] = await db.query(
                `SELECT timestamp, memory FROM metrics 
                WHERE server_id = ? AND timestamp >= ? AND timestamp <= ?
                ORDER BY memory DESC LIMIT 1`,
                [server.id, startDate, endDate]
            );
            
            const [diskPeak] = await db.query(
                `SELECT timestamp, disk FROM metrics 
                WHERE server_id = ? AND timestamp >= ? AND timestamp <= ?
                ORDER BY disk DESC LIMIT 1`,
                [server.id, startDate, endDate]
            );
            
            // Calculate uptime percentage based on server's actual active time
            // Use whichever is later: server creation date or start of report period
            const serverCreated = new Date(server.created_at);
            const effectiveStartDate = serverCreated > startDate ? serverCreated : startDate;
            
            // Calculate minutes since effective start date
            const minutesSinceStart = Math.max(0, (endDate.getTime() - effectiveStartDate.getTime()) / (1000 * 60));
            const expectedDataPoints = minutesSinceStart / 5; // 5-minute intervals
            const actualDataPoints = currentMetrics[0]?.data_points || 0;
            
            // Avoid division by zero for brand new servers
            const uptimePercentage = expectedDataPoints > 0 
                ? Math.min(100, (actualDataPoints / expectedDataPoints) * 100)
                : 100; // New server with no expected data yet
            
            // Calculate downtime in minutes
            const downtimeMinutes = Math.max(0, (expectedDataPoints - actualDataPoints) * 5);
            
            // Get alerts for this server
            const [alerts] = await db.query(
                `SELECT alert_type, COUNT(*) as count 
                FROM alert_history 
                WHERE server_id = ? AND sent_at >= ? AND sent_at <= ?
                GROUP BY alert_type`,
                [server.id, startDate, endDate]
            );
            
            const serverAlertCount = alerts.reduce((sum, a) => sum + a.count, 0);
            totalAlerts += serverAlertCount;
            
            // Generate recommendations
            const recommendations = [];
            const avgDisk = parseFloat(currentMetrics[0]?.avg_disk || 0);
            const avgMemory = parseFloat(currentMetrics[0]?.avg_memory || 0);
            const avgCpu = parseFloat(currentMetrics[0]?.avg_cpu || 0);
            
            if (avgDisk > 85) {
                recommendations.push(`Disk usage averaging ${avgDisk.toFixed(1)}%, consider cleanup or expansion`);
            }
            if (avgMemory > 85) {
                recommendations.push(`Memory usage averaging ${avgMemory.toFixed(1)}%, consider adding RAM`);
            }
            if (avgCpu > 80) {
                recommendations.push(`CPU usage averaging ${avgCpu.toFixed(1)}%, may need more cores`);
            }
            if (uptimePercentage < 95) {
                recommendations.push(`Uptime only ${uptimePercentage.toFixed(1)}%, investigate connectivity issues`);
            }
            
            // Calculate trends
            const prevAvgCpu = parseFloat(prevMetrics[0]?.avg_cpu || 0);
            const prevAvgMemory = parseFloat(prevMetrics[0]?.avg_memory || 0);
            const prevAvgDisk = parseFloat(prevMetrics[0]?.avg_disk || 0);
            
            const cpuTrend = avgCpu - prevAvgCpu;
            const memoryTrend = avgMemory - prevAvgMemory;
            const diskTrend = avgDisk - prevAvgDisk;
            
            serverStats.push({
                name: server.name || server.hostname,
                hostname: server.hostname,
                uptime_percentage: uptimePercentage,
                downtime_minutes: downtimeMinutes,
                avg_cpu: avgCpu,
                avg_memory: avgMemory,
                avg_disk: avgDisk,
                peak_cpu: parseFloat(currentMetrics[0]?.peak_cpu || 0),
                peak_memory: parseFloat(currentMetrics[0]?.peak_memory || 0),
                peak_disk: parseFloat(currentMetrics[0]?.peak_disk || 0),
                peak_cpu_time: cpuPeak[0]?.timestamp,
                peak_memory_time: memPeak[0]?.timestamp,
                peak_disk_time: diskPeak[0]?.timestamp,
                alerts: alerts,
                alert_count: serverAlertCount,
                recommendations: recommendations,
                cpu_trend: cpuTrend,
                memory_trend: memoryTrend,
                disk_trend: diskTrend
            });
            
            totalUptimePercentage += uptimePercentage;
        }
        
        const avgUptimePercentage = totalUptimePercentage / servers.length;
        
        // Generate and send email
        const reportMonth = new Date().toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
        const html = generateReportHTML({
            month: reportMonth,
            serverCount: servers.length,
            avgUptime: avgUptimePercentage,
            totalAlerts: totalAlerts,
            servers: serverStats,
            plan: user.plan
        });
        
        const sent = await sendEmail(
            user.email,
            `Your Monthly Server Report - ${reportMonth}`,
            html,
            `Your BoxWatch Monthly Server Report for ${reportMonth}`
        );
        
        if (sent) {
            // Update last_report_sent
            await db.query(
                'UPDATE users SET last_report_sent = CURDATE() WHERE id = ?',
                [userId]
            );
            
            return { success: true, email: user.email };
        }
        
        return { success: false, reason: 'Failed to send email' };
        
    } catch (error) {
        console.error(`Failed to generate report for user ${userId}:`, error);
        return { success: false, reason: error.message };
    }
}

// Generate monthly reports for all users
async function generateMonthlyReports() {
    console.log('Starting monthly report generation...');
    
    try {
        // Get all users who want monthly reports
        const [users] = await db.query(
            'SELECT id, email FROM users WHERE monthly_report = TRUE AND email_verified = TRUE'
        );
        
        console.log(`Found ${users.length} users to send reports to`);
        
        const results = {
            total: users.length,
            sent: 0,
            failed: 0,
            skipped: 0,
            errors: []
        };
        
        for (const user of users) {
            const result = await generateUserReport(user.id);
            
            if (result.success) {
                results.sent++;
                console.log(`✓ Sent report to ${user.email}`);
            } else if (result.reason === 'No active servers') {
                results.skipped++;
                console.log(`- Skipped ${user.email} (no active servers)`);
            } else {
                results.failed++;
                results.errors.push({ email: user.email, reason: result.reason });
                console.log(`✗ Failed to send to ${user.email}: ${result.reason}`);
            }
            
            // Small delay to avoid rate limiting
            await new Promise(resolve => setTimeout(resolve, 100));
        }
        
        console.log('Monthly report generation complete:', results);
        return results;
        
    } catch (error) {
        console.error('Failed to generate monthly reports:', error);
        throw error;
    }
}

// Generate HTML email template
function generateReportHTML({ month, serverCount, avgUptime, totalAlerts, servers, plan }) {
    const appUrl = process.env.APP_URL;
    
    const getTrendIcon = (trend) => {
        if (Math.abs(trend) < 1) return '→'; // No significant change
        return trend > 0 ? '↑' : '↓';
    };
    
    const getTrendColor = (trend, inverse = false) => {
        if (Math.abs(trend) < 1) return '#64748b'; // gray for no change
        const isGood = inverse ? trend < 0 : trend > 0;
        return isGood ? '#10b981' : '#ef4444'; // green or red
    };
    
    const formatDate = (date) => {
        if (!date) return 'N/A';
        return new Date(date).toLocaleString('en-US', { 
            month: 'short', 
            day: 'numeric', 
            hour: '2-digit', 
            minute: '2-digit' 
        });
    };
    
    const serversHTML = servers.map(server => `
        <tr>
            <td style="padding: 16px; border-bottom: 1px solid #334155;">
                <div style="font-weight: 600; color: #f1f5f9; margin-bottom: 4px;">${esc(server.name)}</div>
                <div style="font-size: 12px; color: #64748b; font-family: monospace;">${esc(server.hostname)}</div>
            </td>
            <td style="padding: 16px; border-bottom: 1px solid #334155; text-align: center;">
                <div style="font-weight: 600; color: ${server.uptime_percentage >= 99 ? '#10b981' : server.uptime_percentage >= 95 ? '#f59e0b' : '#ef4444'};">
                    ${server.uptime_percentage.toFixed(2)}%
                </div>
                <div style="font-size: 11px; color: #64748b; margin-top: 4px;">
                    ${Math.round(server.downtime_minutes)} min down
                </div>
            </td>
            <td style="padding: 16px; border-bottom: 1px solid #334155; text-align: center;">
                <div style="color: #94a3b8;">${server.avg_cpu.toFixed(1)}%</div>
                <div style="font-size: 11px; color: ${getTrendColor(server.cpu_trend, true)}; margin-top: 2px;">
                    ${getTrendIcon(server.cpu_trend)} ${Math.abs(server.cpu_trend).toFixed(1)}%
                </div>
                <div style="font-size: 10px; color: #64748b; margin-top: 4px;">
                    Peak: ${server.peak_cpu.toFixed(1)}%
                </div>
            </td>
            <td style="padding: 16px; border-bottom: 1px solid #334155; text-align: center;">
                <div style="color: #94a3b8;">${server.avg_memory.toFixed(1)}%</div>
                <div style="font-size: 11px; color: ${getTrendColor(server.memory_trend, true)}; margin-top: 2px;">
                    ${getTrendIcon(server.memory_trend)} ${Math.abs(server.memory_trend).toFixed(1)}%
                </div>
                <div style="font-size: 10px; color: #64748b; margin-top: 4px;">
                    Peak: ${server.peak_memory.toFixed(1)}%
                </div>
            </td>
            <td style="padding: 16px; border-bottom: 1px solid #334155; text-align: center;">
                <div style="color: #94a3b8;">${server.avg_disk.toFixed(1)}%</div>
                <div style="font-size: 11px; color: ${getTrendColor(server.disk_trend, true)}; margin-top: 2px;">
                    ${getTrendIcon(server.disk_trend)} ${Math.abs(server.disk_trend).toFixed(1)}%
                </div>
                <div style="font-size: 10px; color: #64748b; margin-top: 4px;">
                    Peak: ${server.peak_disk.toFixed(1)}%
                </div>
            </td>
            <td style="padding: 16px; border-bottom: 1px solid #334155; text-align: center;">
                <div style="font-weight: 600; color: ${server.alert_count === 0 ? '#10b981' : '#f59e0b'};">
                    ${server.alert_count}
                </div>
            </td>
        </tr>
        ${server.recommendations.length > 0 ? `
        <tr>
            <td colspan="6" style="padding: 12px 16px; border-bottom: 1px solid #334155; background: rgba(245, 158, 11, 0.05);">
                <div style="font-size: 12px; color: #f59e0b; font-weight: 600; margin-bottom: 6px;">💡 Recommendations:</div>
                ${server.recommendations.map(rec => `
                    <div style="font-size: 12px; color: #94a3b8; margin-bottom: 4px;">• ${rec}</div>
                `).join('')}
            </td>
        </tr>
        ` : ''}
    `).join('');
    
    return `
        <!DOCTYPE html>
        <html>
        <head>
            <meta charset="utf-8">
            <meta name="viewport" content="width=device-width, initial-scale=1.0">
        </head>
        <body style="margin: 0; padding: 0; background-color: #0f172a; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;">
            <div style="max-width: 800px; margin: 0 auto; padding: 40px 20px;">
                
                <!-- Header -->
                <div style="text-align: center; margin-bottom: 32px;">
                    <div style="display: inline-block; background: linear-gradient(135deg, #06b6d4, #10b981); -webkit-background-clip: text; -webkit-text-fill-color: transparent; font-size: 28px; font-weight: 700; letter-spacing: -1px;">
                        ◉ BoxWatch
                    </div>
                    <h1 style="color: #f1f5f9; margin: 16px 0 8px 0; font-size: 24px; font-weight: 600;">
                        Your Monthly Server Report
                    </h1>
                    <p style="color: #64748b; margin: 0; font-size: 14px;">${month}</p>
                </div>
                
                <!-- Summary Cards -->
                <div style="display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; margin-bottom: 32px;">
                    <!-- Total Servers -->
                    <div style="background: linear-gradient(135deg, #1e293b 0%, #0f172a 100%); border: 1px solid #334155; border-radius: 12px; padding: 20px; text-align: center;">
                        <div style="font-size: 32px; font-weight: 700; color: #06b6d4; margin-bottom: 8px;">
                            ${serverCount}
                        </div>
                        <div style="font-size: 13px; color: #94a3b8;">
                            Active Servers
                        </div>
                    </div>
                    
                    <!-- Average Uptime -->
                    <div style="background: linear-gradient(135deg, #1e293b 0%, #0f172a 100%); border: 1px solid #334155; border-radius: 12px; padding: 20px; text-align: center;">
                        <div style="font-size: 32px; font-weight: 700; color: ${avgUptime >= 99 ? '#10b981' : avgUptime >= 95 ? '#f59e0b' : '#ef4444'}; margin-bottom: 8px;">
                            ${avgUptime.toFixed(1)}%
                        </div>
                        <div style="font-size: 13px; color: #94a3b8;">
                            Average Uptime
                        </div>
                    </div>
                    
                    <!-- Total Alerts -->
                    <div style="background: linear-gradient(135deg, #1e293b 0%, #0f172a 100%); border: 1px solid #334155; border-radius: 12px; padding: 20px; text-align: center;">
                        <div style="font-size: 32px; font-weight: 700; color: ${totalAlerts === 0 ? '#10b981' : '#f59e0b'}; margin-bottom: 8px;">
                            ${totalAlerts}
                        </div>
                        <div style="font-size: 13px; color: #94a3b8;">
                            Total Alerts
                        </div>
                    </div>
                </div>
                
                <!-- Server Details Table -->
                <div style="background: #1e293b; border: 1px solid #334155; border-radius: 12px; overflow: hidden; margin-bottom: 24px;">
                    <div style="padding: 20px; border-bottom: 1px solid #334155;">
                        <h2 style="color: #f1f5f9; margin: 0; font-size: 18px; font-weight: 600;">
                            Server Performance
                        </h2>
                    </div>
                    <table style="width: 100%; border-collapse: collapse;">
                        <thead>
                            <tr style="background: rgba(6, 182, 212, 0.05);">
                                <th style="padding: 12px 16px; text-align: left; font-size: 11px; font-weight: 600; color: #64748b; text-transform: uppercase; letter-spacing: 0.5px;">Server</th>
                                <th style="padding: 12px 16px; text-align: center; font-size: 11px; font-weight: 600; color: #64748b; text-transform: uppercase; letter-spacing: 0.5px;">Uptime</th>
                                <th style="padding: 12px 16px; text-align: center; font-size: 11px; font-weight: 600; color: #64748b; text-transform: uppercase; letter-spacing: 0.5px;">CPU</th>
                                <th style="padding: 12px 16px; text-align: center; font-size: 11px; font-weight: 600; color: #64748b; text-transform: uppercase; letter-spacing: 0.5px;">Memory</th>
                                <th style="padding: 12px 16px; text-align: center; font-size: 11px; font-weight: 600; color: #64748b; text-transform: uppercase; letter-spacing: 0.5px;">Disk</th>
                                <th style="padding: 12px 16px; text-align: center; font-size: 11px; font-weight: 600; color: #64748b; text-transform: uppercase; letter-spacing: 0.5px;">Alerts</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${serversHTML}
                        </tbody>
                    </table>
                </div>
                
                <!-- CTA Button -->
                <div style="text-align: center; margin: 32px 0;">
                    <a href="${appUrl}/dashboard" 
                       style="display: inline-block; background: linear-gradient(135deg, #06b6d4, #10b981); color: #ffffff; text-decoration: none; padding: 16px 40px; border-radius: 8px; font-weight: 600; font-size: 16px; box-shadow: 0 4px 14px rgba(6, 182, 212, 0.3);">
                        View Full Dashboard →
                    </a>
                </div>
                
                <!-- Tips Section -->
                <div style="background: linear-gradient(135deg, rgba(6, 182, 212, 0.1) 0%, rgba(16, 185, 129, 0.1) 100%); border: 1px solid rgba(6, 182, 212, 0.3); border-radius: 12px; padding: 24px; margin-bottom: 24px;">
                    <h3 style="color: #f1f5f9; margin: 0 0 16px 0; font-size: 16px; font-weight: 600;">
                        💡 Pro Tips
                    </h3>
                    <ul style="margin: 0; padding-left: 20px; color: #94a3b8; font-size: 14px; line-height: 1.8;">
                        <li>Uptime below 99%? Check your network connectivity and agent status.</li>
                        <li>High disk usage? Consider setting up automated cleanup or expanding storage.</li>
                        <li>Frequent alerts? Adjust your alert thresholds in Settings to reduce noise.</li>
                        <li>Want faster updates? Upgrade to Pro for 5-minute intervals (vs 60-minute on Hobby).</li>
                    </ul>
                </div>
                
                <!-- Footer -->
                <div style="border-top: 1px solid #334155; padding-top: 24px; text-align: center;">
                    <p style="color: #64748b; font-size: 13px; margin: 0 0 12px 0;">
                        You're receiving this report because monthly reports are enabled in your settings.
                    </p>
                    <p style="color: #64748b; font-size: 13px; margin: 0 0 16px 0;">
                        <a href="${appUrl}/dashboard/settings" style="color: #06b6d4; text-decoration: none;">
                            Manage your preferences
                        </a> • 
                        <a href="${appUrl}/dashboard/settings" style="color: #64748b; text-decoration: none;">
                            Unsubscribe from monthly reports
                        </a>
                    </p>
                    <p style="color: #475569; font-size: 12px; margin: 0;">
                        <a href="${appUrl}" style="color: #06b6d4; text-decoration: none;">Open BoxWatch</a>
                    </p>
                </div>
                
            </div>
        </body>
        </html>
    `;
}

module.exports = {
    generateMonthlyReports,
    generateUserReport,
    generateReportHTML
};
