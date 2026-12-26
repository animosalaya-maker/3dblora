Nightly backups of the live data (newest 14 days).
Restore: cat backups/DAY.gz.part* > db.dump; pg_restore --no-owner -d $DATABASE_URL db.dump
