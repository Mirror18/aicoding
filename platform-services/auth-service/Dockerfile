FROM eclipse-temurin:21-jre
WORKDIR /app
COPY auth-service/target/auth-service-0.1.0.jar app.jar
ENV AICODING_SERVICE=auth-service
EXPOSE 8180
ENTRYPOINT ["java","-jar","/app/app.jar"]
