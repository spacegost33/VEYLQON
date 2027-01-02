-- Run as database owner after worker/migrations/veylqon-skilqon.sql.
-- Substitute the restricted Hyperdrive login in the declaration after verifying it.
BEGIN;
DO $permissions$
DECLARE target text := 'REPLACE_WITH_HYPERDRIVE_ROLE';
BEGIN
 IF target=current_user OR NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname=target AND rolcanlogin AND NOT rolsuper AND NOT rolcreaterole AND NOT rolbypassrls)
 OR EXISTS (SELECT 1 FROM pg_roles WHERE rolname='neon_superuser' AND pg_has_role(target,oid,'MEMBER'))
 OR EXISTS (SELECT 1 FROM pg_database WHERE datname=current_database() AND pg_get_userbyid(datdba)=target)
 THEN RAISE EXCEPTION 'Use an existing restricted login'; END IF;
 EXECUTE format('GRANT SELECT,INSERT,UPDATE,DELETE ON public.sq_profiles,public.sq_private,public.sq_trainers,public.sq_trainer_changes,public.sq_trainer_portraits,public.sq_trainer_evidence,public.sq_courses,public.sq_lessons,public.sq_course_assets,public.sq_lesson_videos,public.sq_video_budget,public.sq_course_covers,public.sq_course_quizzes,public.sq_quiz_submissions,public.sq_enrollments,public.sq_completions,public.sq_offers,public.sq_availability_blocks,public.sq_slots,public.sq_bookings,public.sq_booking_events,public.sq_reschedule,public.sq_booking_messages,public.sq_booking_attachments,public.sq_live_peers,public.sq_live_signals,public.sq_certificates,public.sq_reviews,public.sq_content,public.sq_taxonomy,public.sq_support,public.sq_support_messages,public.sq_finance_policies,public.sq_coupon_drafts,public.sq_privacy_requests,public.sq_guardian_links,public.sq_notification_reads,public.sq_admin_sessions TO %I',target);
 EXECUTE format('GRANT SELECT,INSERT(owner,role,enabled,created),UPDATE(seed,pending_seed,last_step,enabled) ON public.sq_admin TO %I',target);
 EXECUTE format('GRANT SELECT,INSERT ON public.sq_audit TO %I',target);
 EXECUTE format('REVOKE DELETE,TRUNCATE ON public.sq_commerce_settings FROM %I',target);
 EXECUTE format('GRANT SELECT,INSERT,UPDATE ON public.sq_commerce_settings TO %I',target);
END; $permissions$;
COMMIT;
