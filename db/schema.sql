
/*!40101 SET @OLD_CHARACTER_SET_CLIENT=@@CHARACTER_SET_CLIENT */;
/*!40101 SET @OLD_CHARACTER_SET_RESULTS=@@CHARACTER_SET_RESULTS */;
/*!40101 SET @OLD_COLLATION_CONNECTION=@@COLLATION_CONNECTION */;
/*!50503 SET NAMES utf8mb4 */;
/*!40103 SET @OLD_TIME_ZONE=@@TIME_ZONE */;
/*!40103 SET TIME_ZONE='+00:00' */;
/*!40014 SET @OLD_UNIQUE_CHECKS=@@UNIQUE_CHECKS, UNIQUE_CHECKS=0 */;
/*!40014 SET @OLD_FOREIGN_KEY_CHECKS=@@FOREIGN_KEY_CHECKS, FOREIGN_KEY_CHECKS=0 */;
/*!40101 SET @OLD_SQL_MODE=@@SQL_MODE, SQL_MODE='NO_AUTO_VALUE_ON_ZERO' */;
/*!40111 SET @OLD_SQL_NOTES=@@SQL_NOTES, SQL_NOTES=0 */;DROP TABLE IF EXISTS `alert_history`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `alert_history` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `user_id` int NOT NULL,
  `server_id` varchar(36) NOT NULL,
  `alert_type` varchar(50) NOT NULL,
  `message` text,
  `sent_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `acknowledged` tinyint(1) NOT NULL DEFAULT '0',
  `acknowledged_at` timestamp NULL DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_user_server` (`user_id`,`server_id`,`sent_at`),
  KEY `idx_sent_at` (`sent_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `alert_rules`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `alert_rules` (
  `id` int NOT NULL AUTO_INCREMENT,
  `user_id` int NOT NULL,
  `server_id` varchar(36) DEFAULT NULL,
  `alert_type` enum('server_offline','cpu_high','memory_high','disk_high') NOT NULL,
  `threshold` int DEFAULT NULL,
  `enabled` tinyint(1) DEFAULT '1',
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `last_triggered_at` timestamp NULL DEFAULT NULL,
  `cooldown_minutes` int DEFAULT '60',
  PRIMARY KEY (`id`),
  KEY `idx_user_enabled` (`user_id`,`enabled`),
  KEY `idx_server` (`server_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `alerts`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `alerts` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `user_id` int NOT NULL,
  `server_id` varchar(36) NOT NULL,
  `type` varchar(50) NOT NULL,
  `message` text,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_server_time` (`server_id`,`created_at`),
  KEY `idx_user` (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `api_endpoints`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `api_endpoints` (
  `id` int NOT NULL AUTO_INCREMENT,
  `user_id` int NOT NULL,
  `name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `servers` json DEFAULT NULL,
  `metrics` json DEFAULT NULL,
  `api_key` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `api_key` (`api_key`),
  KEY `idx_user_id` (`user_id`),
  KEY `idx_api_key` (`api_key`),
  CONSTRAINT `api_endpoints_ibfk_1` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `api_keys`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `api_keys` (
  `id` int NOT NULL AUTO_INCREMENT,
  `user_id` int NOT NULL,
  `key_hash` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `key_enc` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `key_prefix` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL,
  `scope` enum('full','endpoint','tv','agent') COLLATE utf8mb4_unicode_ci NOT NULL,
  `name` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `last_used` timestamp NULL DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_user_id` (`user_id`),
  KEY `idx_key_hash` (`key_hash`),
  CONSTRAINT `api_keys_ibfk_1` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
DROP TABLE IF EXISTS `cron_checks`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `cron_checks` (
  `id` int NOT NULL AUTO_INCREMENT,
  `user_id` int NOT NULL,
  `server_id` int DEFAULT NULL,
  `name` varchar(100) NOT NULL,
  `slug` varchar(36) NOT NULL,
  `interval_seconds` int NOT NULL,
  `grace_seconds` int NOT NULL DEFAULT '300',
  `max_duration_seconds` int DEFAULT NULL,
  `enabled` tinyint(1) NOT NULL DEFAULT '1',
  `alert_on_missed` tinyint(1) NOT NULL DEFAULT '1',
  `alert_on_fail` tinyint(1) NOT NULL DEFAULT '1',
  `alert_on_stuck` tinyint(1) NOT NULL DEFAULT '1',
  `alert_on_long` tinyint(1) NOT NULL DEFAULT '0',
  `status` enum('new','up','grace','down','failing','running_long') NOT NULL DEFAULT 'new',
  `alerted_state` enum('missed','failing','stuck','running_long') DEFAULT NULL,
  `last_ping_at` timestamp NULL DEFAULT NULL,
  `last_start_at` timestamp NULL DEFAULT NULL,
  `last_success_at` timestamp NULL DEFAULT NULL,
  `last_fail_at` timestamp NULL DEFAULT NULL,
  `last_duration_seconds` int DEFAULT NULL,
  `last_exit_code` int DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `slug` (`slug`),
  KEY `server_id` (`server_id`),
  KEY `idx_user` (`user_id`),
  KEY `idx_enabled` (`enabled`),
  CONSTRAINT `cron_checks_ibfk_2` FOREIGN KEY (`server_id`) REFERENCES `servers` (`id`) ON DELETE SET NULL,
  CONSTRAINT `cron_checks_user_fk` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `cron_pings`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `cron_pings` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `check_id` int NOT NULL,
  `received_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `ping_type` enum('start','success','fail') NOT NULL,
  `exit_code` int DEFAULT NULL,
  `duration_seconds` int DEFAULT NULL,
  `source_ip` varchar(45) DEFAULT NULL,
  `user_agent` varchar(255) DEFAULT NULL,
  `body` text,
  PRIMARY KEY (`id`),
  KEY `idx_check_received` (`check_id`,`received_at` DESC),
  CONSTRAINT `cron_pings_ibfk_1` FOREIGN KEY (`check_id`) REFERENCES `cron_checks` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `dashboards`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `dashboards` (
  `id` int NOT NULL AUTO_INCREMENT,
  `user_id` int NOT NULL,
  `name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `layout` json DEFAULT NULL,
  `tv_key` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `tv_key` (`tv_key`),
  KEY `idx_user_id` (`user_id`),
  KEY `idx_tv_key` (`tv_key`),
  CONSTRAINT `dashboards_ibfk_1` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `devices`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `devices` (
  `id` int NOT NULL AUTO_INCREMENT,
  `user_id` int NOT NULL,
  `expo_push_token` varchar(255) NOT NULL,
  `platform` varchar(16) NOT NULL,
  `enabled` tinyint(1) NOT NULL DEFAULT '1',
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `last_seen` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `expo_push_token` (`expo_push_token`),
  KEY `idx_devices_user` (`user_id`),
  CONSTRAINT `fk_devices_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
DROP TABLE IF EXISTS `incident_updates`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `incident_updates` (
  `id` varchar(36) NOT NULL,
  `incident_id` varchar(36) NOT NULL,
  `status` enum('investigating','identified','monitoring','resolved') DEFAULT NULL,
  `message` text NOT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_incident_id` (`incident_id`),
  KEY `idx_created_at` (`created_at`),
  CONSTRAINT `incident_updates_ibfk_1` FOREIGN KEY (`incident_id`) REFERENCES `incidents` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `incidents`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `incidents` (
  `id` varchar(36) NOT NULL,
  `status_page_id` varchar(36) NOT NULL,
  `title` varchar(255) NOT NULL,
  `status` enum('investigating','identified','monitoring','resolved') DEFAULT 'investigating',
  `severity` enum('minor','major','critical') DEFAULT 'minor',
  `message` text,
  `affected_servers` json DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `resolved_at` timestamp NULL DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_status_page_id` (`status_page_id`),
  KEY `idx_created_at` (`created_at`),
  CONSTRAINT `incidents_ibfk_1` FOREIGN KEY (`status_page_id`) REFERENCES `status_pages` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `maintenance_windows`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `maintenance_windows` (
  `id` int NOT NULL AUTO_INCREMENT,
  `user_id` int NOT NULL,
  `server_id` int DEFAULT NULL,
  `group_id` int DEFAULT NULL,
  `title` varchar(255) NOT NULL,
  `notes` text,
  `start_time` datetime NOT NULL,
  `end_time` datetime NOT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `user_id` (`user_id`),
  KEY `server_id` (`server_id`),
  KEY `group_id` (`group_id`),
  CONSTRAINT `maintenance_windows_ibfk_1` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`),
  CONSTRAINT `maintenance_windows_ibfk_2` FOREIGN KEY (`server_id`) REFERENCES `servers` (`id`),
  CONSTRAINT `maintenance_windows_ibfk_3` FOREIGN KEY (`group_id`) REFERENCES `server_groups` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `metrics`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `metrics` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `server_id` int NOT NULL,
  `timestamp` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `cpu` decimal(5,2) DEFAULT NULL,
  `memory` decimal(5,2) DEFAULT NULL,
  `disk` decimal(5,2) DEFAULT NULL,
  `disk_mnt` float DEFAULT NULL,
  `network_in` bigint DEFAULT '0',
  `network_out` bigint DEFAULT '0',
  `load_1m` decimal(10,2) DEFAULT NULL,
  `load_5m` decimal(10,2) DEFAULT NULL,
  `load_15m` decimal(10,2) DEFAULT NULL,
  `uptime` bigint DEFAULT '0',
  PRIMARY KEY (`id`),
  KEY `idx_server_timestamp` (`server_id`,`timestamp`),
  KEY `idx_timestamp` (`timestamp`),
  CONSTRAINT `metrics_ibfk_1` FOREIGN KEY (`server_id`) REFERENCES `servers` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `process_samples`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `process_samples` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `watched_process_id` int NOT NULL,
  `recorded_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `instance_count` int NOT NULL,
  `cpu` decimal(5,2) DEFAULT NULL,
  `rss_bytes` bigint DEFAULT NULL,
  `rss_pct` decimal(5,2) DEFAULT NULL,
  `oldest_start_unix` bigint DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_proc_recorded` (`watched_process_id`,`recorded_at` DESC),
  CONSTRAINT `process_samples_ibfk_1` FOREIGN KEY (`watched_process_id`) REFERENCES `watched_processes` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `server_groups`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `server_groups` (
  `id` int NOT NULL AUTO_INCREMENT,
  `user_id` int NOT NULL,
  `name` varchar(100) NOT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `user_id` (`user_id`),
  CONSTRAINT `server_groups_ibfk_1` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `servers`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `servers` (
  `id` int NOT NULL AUTO_INCREMENT,
  `user_id` int NOT NULL,
  `name` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `hostname` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `ip` varchar(45) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `os` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `status` enum('online','offline','warning','critical','maintenance') COLLATE utf8mb4_unicode_ci DEFAULT 'offline',
  `active` tinyint(1) DEFAULT '1',
  `agent_key` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `last_seen` timestamp NULL DEFAULT NULL,
  `last_agent_version` varchar(20) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `enabled_metrics` json DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `group_id` int DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `agent_key` (`agent_key`),
  KEY `idx_user_id` (`user_id`),
  KEY `idx_agent_key` (`agent_key`),
  KEY `fk_servers_group` (`group_id`),
  CONSTRAINT `fk_servers_group` FOREIGN KEY (`group_id`) REFERENCES `server_groups` (`id`) ON DELETE SET NULL,
  CONSTRAINT `servers_ibfk_1` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `status_pages`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `status_pages` (
  `id` varchar(36) NOT NULL,
  `user_id` int NOT NULL,
  `slug` varchar(50) NOT NULL,
  `name` varchar(255) NOT NULL,
  `description` text,
  `logo_url` varchar(500) DEFAULT NULL,
  `servers` json DEFAULT NULL,
  `theme` varchar(20) DEFAULT 'dark',
  `custom_domain` varchar(255) DEFAULT NULL,
  `enabled` tinyint(1) DEFAULT '1',
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `slug` (`slug`),
  KEY `idx_user_id` (`user_id`),
  KEY `idx_slug` (`slug`),
  CONSTRAINT `status_pages_ibfk_1` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `uptime_check_probes`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `uptime_check_probes` (
  `check_id` int NOT NULL,
  `server_id` int NOT NULL,
  `last_result_at` timestamp NULL DEFAULT NULL,
  `last_ok` tinyint(1) DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`check_id`,`server_id`),
  KEY `idx_server` (`server_id`),
  CONSTRAINT `uptime_check_probes_ibfk_1` FOREIGN KEY (`check_id`) REFERENCES `uptime_checks` (`id`) ON DELETE CASCADE,
  CONSTRAINT `uptime_check_probes_ibfk_2` FOREIGN KEY (`server_id`) REFERENCES `servers` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `uptime_checks`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `uptime_checks` (
  `id` int NOT NULL AUTO_INCREMENT,
  `user_id` int NOT NULL,
  `name` varchar(100) NOT NULL,
  `check_type` enum('http','tcp','tls_expiry') NOT NULL,
  `target` varchar(500) NOT NULL,
  `expected_status_codes` varchar(100) DEFAULT NULL,
  `max_latency_ms` int DEFAULT NULL,
  `body_contains` varchar(500) DEFAULT NULL,
  `follow_redirects` tinyint(1) DEFAULT '1',
  `tls_warn_days_before_expiry` int DEFAULT '14',
  `timeout_seconds` int DEFAULT '10',
  `enabled` tinyint(1) NOT NULL DEFAULT '1',
  `alert_on_down` tinyint(1) NOT NULL DEFAULT '1',
  `alert_on_recovery` tinyint(1) NOT NULL DEFAULT '0',
  `alert_on_cert_expiry` tinyint(1) NOT NULL DEFAULT '1',
  `last_status` enum('pending','up','degraded','down') NOT NULL DEFAULT 'pending',
  `last_aggregated_at` timestamp NULL DEFAULT NULL,
  `consecutive_failures` int NOT NULL DEFAULT '0',
  `alerted_state` enum('down') DEFAULT NULL,
  `alerted_cert_expiring` tinyint(1) NOT NULL DEFAULT '0',
  `last_cert_days_left` int DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_user` (`user_id`),
  KEY `idx_enabled` (`enabled`),
  CONSTRAINT `uptime_checks_user_fk` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `uptime_probe_results`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `uptime_probe_results` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `check_id` int NOT NULL,
  `server_id` int NOT NULL,
  `executed_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `ok` tinyint(1) NOT NULL,
  `status_code` int DEFAULT NULL,
  `latency_ms` int DEFAULT NULL,
  `body_matched` tinyint(1) DEFAULT NULL,
  `cert_days_left` int DEFAULT NULL,
  `error_kind` varchar(50) DEFAULT NULL,
  `error_message` varchar(255) DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `server_id` (`server_id`),
  KEY `idx_check_executed` (`check_id`,`executed_at` DESC),
  KEY `idx_check_server_executed` (`check_id`,`server_id`,`executed_at` DESC),
  CONSTRAINT `uptime_probe_results_ibfk_1` FOREIGN KEY (`check_id`) REFERENCES `uptime_checks` (`id`) ON DELETE CASCADE,
  CONSTRAINT `uptime_probe_results_ibfk_2` FOREIGN KEY (`server_id`) REFERENCES `servers` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `users`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `users` (
  `id` int NOT NULL AUTO_INCREMENT,
  `email` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `password_hash` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `plan` enum('hobby','pro','team','scale') COLLATE utf8mb4_unicode_ci DEFAULT 'hobby',
  `is_admin` tinyint(1) NOT NULL DEFAULT '0',
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `email_verified` tinyint(1) DEFAULT '0',
  `verification_token` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `preferences` json DEFAULT NULL,
  `monthly_report` tinyint(1) DEFAULT '1',
  `last_report_sent` date DEFAULT NULL,
  `slack_webhook` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `discord_webhook` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `bonus_servers` int DEFAULT '0',
  `alert_mode` enum('immediate','digest') COLLATE utf8mb4_unicode_ci DEFAULT 'immediate',
  `two_factor_enabled` tinyint(1) DEFAULT '0',
  `two_factor_secret` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `recovery_codes` json DEFAULT NULL,
  `digest_frequency` enum('none','weekly','monthly','both') COLLATE utf8mb4_unicode_ci DEFAULT 'none',
  PRIMARY KEY (`id`),
  UNIQUE KEY `email` (`email`),
  KEY `idx_email` (`email`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `watched_processes`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `watched_processes` (
  `id` int NOT NULL AUTO_INCREMENT,
  `server_id` int NOT NULL,
  `user_id` int NOT NULL,
  `process_name` varchar(100) NOT NULL,
  `enabled` tinyint(1) NOT NULL DEFAULT '1',
  `alert_on_down` tinyint(1) NOT NULL DEFAULT '1',
  `alert_on_restart` tinyint(1) NOT NULL DEFAULT '0',
  `alert_on_cpu` tinyint(1) NOT NULL DEFAULT '0',
  `alert_on_memory` tinyint(1) NOT NULL DEFAULT '0',
  `cpu_threshold_pct` decimal(5,2) DEFAULT '50.00',
  `memory_threshold_pct` decimal(5,2) DEFAULT '25.00',
  `last_sample_at` timestamp NULL DEFAULT NULL,
  `last_count` int DEFAULT NULL,
  `last_cpu` decimal(5,2) DEFAULT NULL,
  `last_rss_bytes` bigint DEFAULT NULL,
  `last_rss_pct` decimal(5,2) DEFAULT NULL,
  `last_oldest_start_unix` bigint DEFAULT NULL,
  `alerted_state` enum('down','restarted','cpu_high','memory_high') DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uniq_server_process` (`server_id`,`process_name`),
  KEY `idx_user` (`user_id`),
  KEY `idx_server` (`server_id`),
  CONSTRAINT `watched_processes_server_fk` FOREIGN KEY (`server_id`) REFERENCES `servers` (`id`) ON DELETE CASCADE,
  CONSTRAINT `watched_processes_user_fk` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `webhook_endpoints`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `webhook_endpoints` (
  `id` int NOT NULL AUTO_INCREMENT,
  `user_id` int NOT NULL,
  `name` varchar(255) NOT NULL,
  `url` varchar(500) NOT NULL,
  `headers` json DEFAULT NULL,
  `alert_types` json DEFAULT NULL,
  `enabled` tinyint(1) DEFAULT '1',
  `last_triggered` timestamp NULL DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `user_id` (`user_id`),
  CONSTRAINT `webhook_endpoints_ibfk_1` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40103 SET TIME_ZONE=@OLD_TIME_ZONE */;

/*!40101 SET SQL_MODE=@OLD_SQL_MODE */;
/*!40014 SET FOREIGN_KEY_CHECKS=@OLD_FOREIGN_KEY_CHECKS */;
/*!40014 SET UNIQUE_CHECKS=@OLD_UNIQUE_CHECKS */;
/*!40101 SET CHARACTER_SET_CLIENT=@OLD_CHARACTER_SET_CLIENT */;
/*!40101 SET CHARACTER_SET_RESULTS=@OLD_CHARACTER_SET_RESULTS */;
/*!40101 SET COLLATION_CONNECTION=@OLD_COLLATION_CONNECTION */;
/*!40111 SET SQL_NOTES=@OLD_SQL_NOTES */;

