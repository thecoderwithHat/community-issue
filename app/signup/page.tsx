// Route wrapper that renders the shared authentication form in signup mode.
import AuthPage from "@/components/auth/AuthPage";

export default function SignupPage() {
	return <AuthPage mode="signup" />;
}
