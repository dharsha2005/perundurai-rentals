import React, { useState, useEffect } from "react";
import { Routes, Route, Navigate, useLocation } from "react-router-dom";
import Header from "./components/Header";
import HomePage from "./pages/HomePage";
import AuthPage from "./pages/AuthPage";
import PropertyDetails from "./pages/PropertyDetails";
import CartPage from "./pages/CartPage";
import BookingsPage from "./pages/BookingsPage";
import AddPropertyPage from "./pages/AddPropertyPage";
import { useAuth } from "./context/AuthContext";
import API_BASE_URL from "./config/api";

function App() {
  const [properties, setProperties] = useState([]);
  const [status, setStatus] = useState("loading");
  const [cart, setCart] = useState({ items: [] });
  const [bookings, setBookings] = useState([]);
  const { user } = useAuth();

  const { pathname } = useLocation();
  useEffect(() => {
    if (pathname === "/") fetchProperties();
  }, [pathname]);

  useEffect(() => {
    if (user) {
      fetchCart();
      fetchBookings();
    }
  }, [user]);

  const fetchProperties = async () => {
    setStatus("loading");
    try {
      const response = await fetch(
        `${API_BASE_URL}/properties/near-perundurai?includeSold=true`,
        { signal: AbortSignal.timeout(90000) },
      );
      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }
      const data = await response.json();
      if (!Array.isArray(data)) throw new Error("Invalid listings");
      setStatus("ready");
      setProperties(Array.isArray(data) ? data : []);
    } catch (error) {
      console.error("Error fetching properties:", error);
      setStatus("error");
    }
  };

  const fetchCart = async () => {
    const token = localStorage.getItem("token");
    if (!token) return;

    try {
      const response = await fetch(`${API_BASE_URL}/cart`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await response.json();
      setCart(data);
    } catch (error) {
      console.error("Error fetching cart:", error);
    }
  };

  const fetchBookings = async () => {
    const token = localStorage.getItem("token");
    if (!token) return;

    try {
      const response = await fetch(`${API_BASE_URL}/bookings`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await response.json();
      setBookings(data);
    } catch (error) {
      console.error("Error fetching bookings:", error);
    }
  };

  return (
    <div className="rental-app min-h-screen">
      <Header cartItemsCount={cart.items?.length || 0} />
      <main className="container mx-auto px-4 py-8">
        <Routes>
          <Route
            path="/"
            element={
              <HomePage
                properties={properties}
                status={status}
                retry={fetchProperties}
              />
            }
          />
          <Route
            path="/auth"
            element={!user ? <AuthPage /> : <Navigate to="/" />}
          />
          <Route
            path="/property/:id"
            element={<PropertyDetails key={pathname} fetchCart={fetchCart} />}
          />
          <Route
            path="/cart"
            element={
              user ? (
                <CartPage
                  cart={cart}
                  fetchCart={fetchCart}
                  fetchBookings={fetchBookings}
                />
              ) : (
                <Navigate to="/auth" />
              )
            }
          />
          <Route
            path="/bookings"
            element={
              user ? (
                <BookingsPage bookings={bookings} />
              ) : (
                <Navigate to="/auth" />
              )
            }
          />
          <Route
            path="/add-property"
            element={user ? <AddPropertyPage /> : <Navigate to="/auth" />}
          />
        </Routes>
      </main>
    </div>
  );
}

export default App;
