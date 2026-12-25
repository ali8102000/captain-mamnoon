-- Attach the taxi cancellation guard in production migrations, not only in the contract test.
DROP TRIGGER IF EXISTS trg_guard_no_cancel_after_taxi_acceptance ON public.service_requests;
CREATE TRIGGER trg_guard_no_cancel_after_taxi_acceptance
BEFORE UPDATE OF status ON public.service_requests
FOR EACH ROW
EXECUTE FUNCTION public.guard_no_cancel_after_taxi_acceptance();
