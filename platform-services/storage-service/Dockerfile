FROM eclipse-temurin:21-jre
WORKDIR /app
COPY storage-service/target/storage-service-0.1.0.jar app.jar
ENV AICODING_SERVICE=storage-service
EXPOSE 8650
ENTRYPOINT ["java","-jar","/app/app.jar"]
