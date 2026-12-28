FROM eclipse-temurin:21-jre
WORKDIR /app
COPY trace-service/target/trace-service-0.1.0.jar app.jar
ENV AICODING_SERVICE=trace-service
EXPOSE 8600
ENTRYPOINT ["java","-jar","/app/app.jar"]
