FROM eclipse-temurin:21-jre
WORKDIR /app
COPY audit-service/target/audit-service-0.1.0.jar app.jar
ENV AICODING_SERVICE=audit-service
EXPOSE 8660
ENTRYPOINT ["java","-jar","/app/app.jar"]
