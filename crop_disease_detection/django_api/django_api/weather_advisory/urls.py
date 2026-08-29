from django.urls import path
from .views import WeatherAdvisoryAPIView, WeatherChatAPIView, WeatherForecastAPIView

urlpatterns = [
    path('weather-advisory/', WeatherAdvisoryAPIView.as_view(), name='weather_advisory'),
    path('weather-forecast/', WeatherForecastAPIView.as_view(), name='weather_forecast'),
]
