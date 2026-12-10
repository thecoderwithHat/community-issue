// Route wrapper that renders the shared authentication form in login mode.
import AuthPage from "@/components/auth/AuthPage";

export default function LoginPage() {
	return <AuthPage mode="login" />;
}
