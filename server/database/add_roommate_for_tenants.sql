-- Tenants whose room still has a free place can now look for a roommate.
-- A roommate search that was switched on while the person was still a guest was about
-- finding a room to share, so it must not suddenly be shown as a free place in their
-- new room. Hide those searches; the tenant turns the search back on when they want it.
UPDATE roommate_profiles p
JOIN users u ON u.user_id = p.user_id
SET p.status = 'hidden'
WHERE u.role = 'tenant' AND p.status = 'active';
